import type { AddJobFunction } from "graphile-worker";
import type { SqlClient } from "@nettiauto/db";
import {
  NETTIAUTO_DETAIL_MAX_ATTEMPTS,
  NETTIAUTO_SEARCH_MAX_ATTEMPTS,
} from "./nettiauto-fetch-policy";

interface SearchPage {
  crawlRunId: string;
  sourceQueryId: string;
  pageNumber: number;
}

export interface SearchPageCommand extends SearchPage {
  recoveryAttempt?: number;
}

export interface SearchPageJob extends SearchPage {
  priority: number;
  runAt?: Date;
}

// Keep the retry and the pause atomic. Moving queued detail jobs preserves their
// attempt counts and backfill keys, including jobs from an earlier crawl.
export async function scheduleSearchRecovery(
  sql: SqlClient,
  command: SearchPage & { recoveryAttempt: number },
  priority: number,
  runAt: Date,
) {
  const { crawlRunId, sourceQueryId, pageNumber, recoveryAttempt } = command;
  // Pages run sequentially. One key per run also lets detail batches look up
  // the pause by the indexed job key, even with a large detail backlog.
  const key = `nettiauto:search-page:${crawlRunId}:recovery`;
  await sql.begin(async (tx) => {
    const [job] = await tx<{ run_at: Date }[]>`
      select run_at from graphile_worker.add_job(
        'crawl_nettiauto_search_page',
        ${tx.json({ crawlRunId, sourceQueryId, pageNumber, recoveryAttempt })}::json,
        queue_name := 'nettiauto', priority := ${priority}, run_at := ${runAt},
        max_attempts := 1, job_key := ${key}, job_key_mode := 'preserve_run_at'
      )
    `;
    const resumeAt = job!.run_at;
    await tx`
      select count(*) from graphile_worker.reschedule_jobs(array(
        select id from graphile_worker.jobs
        where task_identifier = 'crawl_nettiauto_detail_page'
          and locked_at is null and attempts < max_attempts and run_at < ${resumeAt}
      ), run_at := ${resumeAt})
    `;
  });
}

// New detail batches can arrive from another crawl or the managed backfill.
export async function earliestDetailDispatch(sql: SqlClient, now: number) {
  const [pending] = await sql<{ resumeAt: Date | null }[]>`
    select max(job.run_at) as "resumeAt"
    from crawl_runs run
    join graphile_worker.jobs job on job.key = 'nettiauto:search-page:' || run.id::text || ':recovery'
    where run.status = 'running' and job.attempts < job.max_attempts
  `;
  return Math.max(now, pending?.resumeAt?.getTime() ?? 0);
}

export interface DetailPageJob {
  crawlRunId: string;
  searchQueryId: string;
  sourceListingId: string;
  sourceUrl: string;
  priority: number;
  runAt?: Date;
  force?: boolean;
}

export interface CrawlWorkQueue {
  enqueueSearchResultPage(job: SearchPageJob): Promise<void>;
  enqueueDetailPage(job: DetailPageJob): Promise<void>;
  enqueueHeroImage(job: HeroImageJob): Promise<void>;
}

export interface HeroImageJob {
  listingId: string;
  sourceRawListingRecordId: string;
  assetPath: string;
  variantMask: number;
  runAt?: Date;
}

export function createGraphileCrawlWorkQueue(addJob: AddJobFunction): CrawlWorkQueue {
  return {
    async enqueueHeroImage({ runAt, ...payload }) {
      await addJob("archive_nettiauto_listing_hero", payload, {
        queueName: "nettiauto-hero-images",
        maxAttempts: 3,
        jobKey: `nettiauto:hero:${payload.listingId}`,
        jobKeyMode: "preserve_run_at",
        runAt,
      });
    },
    async enqueueSearchResultPage(job) {
      await addJob(
        "crawl_nettiauto_search_page",
        {
          crawlRunId: job.crawlRunId,
          sourceQueryId: job.sourceQueryId,
          pageNumber: job.pageNumber,
        },
        {
          queueName: "nettiauto",
          maxAttempts: NETTIAUTO_SEARCH_MAX_ATTEMPTS,
          jobKey: `nettiauto:search-page:${job.crawlRunId}:${job.pageNumber}`,
          jobKeyMode: "preserve_run_at",
          priority: job.priority,
          runAt: job.runAt,
        },
      );
    },
    async enqueueDetailPage(job) {
      await addJob(
        "crawl_nettiauto_detail_page",
        {
          crawlRunId: job.crawlRunId,
          detailBackfillRunId: null,
          detailBackfillTargetListingId: null,
          searchQueryId: job.searchQueryId,
          sourceListingId: job.sourceListingId,
          sourceUrl: job.sourceUrl,
          force: job.force ?? false,
        },
        {
          queueName: "nettiauto",
          maxAttempts: NETTIAUTO_DETAIL_MAX_ATTEMPTS,
          jobKey: `nettiauto:detail:${job.crawlRunId}:${job.sourceListingId}`,
          jobKeyMode: "preserve_run_at",
          priority: job.priority,
          runAt: job.runAt,
        },
      );
    },
  };
}
