import type postgres from "postgres";

type Sql = postgres.Sql<Record<string, unknown>>;
type Tx = postgres.TransactionSql<Record<string, unknown>>;

// For selective histories, keep the listing predicate inside both branches of
// the sightings view. OFFSET 0 prevents PostgreSQL flattening this lookup into
// a full scan of closed sightings for each candidate when estimates are low.
export function selectedSightingsSql(mode: "all" | "filtered" | "indexed") {
  if (mode === "indexed") return `from matching_listings matching
    cross join lateral (
      select id, listing_id, crawl_run_id, seen_at, raw_listing_record_id
      from all_listing_sightings where listing_id = matching.listing_id offset 0
    ) sighting
    join selected_runs run on run.id = sighting.crawl_run_id`;
  return `from selected_runs run
    join all_listing_sightings sighting on sighting.crawl_run_id = run.id
    ${mode === "filtered" ? "join matching_listings matching on matching.listing_id = sighting.listing_id" : ""}`;
}

// Both directions copy, compare all columns (including microseconds) and only
// then remove the originals, inside a transaction holding the crawl run lock.
async function move(tx: Tx, ids: string[], restore: boolean) {
  if (!ids.length) return;
  if (restore) {
    await tx`insert into listing_sightings select * from closed_listing_sightings where id=any(${ids}::uuid[])`;
  } else {
    await tx`
      insert into closed_sighting_pages(crawl_run_id,source_fetch_id,search_query_id,crawl_kind)
      select distinct crawl_run_id,source_fetch_id,search_query_id,crawl_kind from listing_sightings
      where id=any(${ids}::uuid[]) on conflict(crawl_run_id,source_fetch_id) do nothing
    `;
    await tx`
      insert into closed_sighting_members(id,listing_id,raw_listing_record_id,seen_at,page_id,page_number,
        position,source_list_id,source_status_label)
      select s.id,s.listing_id,s.raw_listing_record_id,s.seen_at,p.id,s.page_number,
        s.position,s.source_list_id,s.source_status_label
      from listing_sightings s join closed_sighting_pages p using(crawl_run_id,source_fetch_id)
      where s.id=any(${ids}::uuid[])
    `;
  }
  const [check] = await tx`
    with original as (select * from listing_sightings where id=any(${ids}::uuid[])),
      closed as (select * from closed_listing_sightings where id=any(${ids}::uuid[]))
    select (select count(*) from original)::int as originals,(select count(*) from closed)::int as copies,
      exists(select * from original except all select * from closed) as mismatch
  `;
  if (check?.originals !== ids.length || check.copies !== ids.length || check.mismatch) {
    throw new Error("Sighting preservation check failed");
  }
  if (restore) {
    const removed = await tx<{ page_id: number }[]>`
      delete from closed_sighting_members where id=any(${ids}::uuid[]) returning page_id
    `;
    if (removed.length !== ids.length) throw new Error("Sighting restore count mismatch");
    const pages = [...new Set(removed.map(row => row.page_id))];
    await tx`delete from closed_sighting_pages p where p.id=any(${pages}::int[])
      and not exists(select from closed_sighting_members m where m.page_id=p.id)`;
  } else {
    const removed = await tx`delete from listing_sightings where id=any(${ids}::uuid[])`;
    if (removed.count !== ids.length) throw new Error("Sighting compaction count mismatch");
  }
}

// A late page correction uses the normal ON CONFLICT path with its original IDs.
export async function reopenSightingPage(tx: Tx, run: string, fetch: string) {
  const members = await tx<{ id: string }[]>`
    select m.id from closed_sighting_pages p join closed_sighting_members m on m.page_id=p.id
    where p.crawl_run_id=${run} and p.source_fetch_id=${fetch}
  `;
  await move(tx, members.map(m => m.id), true);
}

export async function moveSightingBatch(sql: Sql, restore: boolean, limit = 4000, periodic = false) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 4000) throw new Error("Invalid sighting batch limit");
  return sql.begin(async tx => {
    await tx`set local lock_timeout='2s'`;
    const [run] = restore
      ? await tx`select r.id from crawl_runs r join lateral (
          select 1 from closed_sighting_pages p where p.crawl_run_id=r.id limit 1
        ) pending on true order by r.created_at,r.id limit 1 for update of r`
      : await tx`select r.id from crawl_runs r join lateral (
          select 1 from listing_sightings s where s.crawl_run_id=r.id limit 1
        ) pending on true where status='completed' and is_complete and finished_at is not null
          ${periodic ? tx`and r.finished_at < now() - interval '24 hours'` : tx``}
          order by r.created_at,r.id limit 1 for update of r`;
    if (!run) return 0;
    const rows = restore
      ? await tx`select m.id from closed_sighting_pages p join closed_sighting_members m on m.page_id=p.id
          where p.crawl_run_id=${run.id} limit ${limit} for update of m`
      : await tx`select id from listing_sightings where crawl_run_id=${run.id}
          order by listing_id,source_fetch_id limit ${limit} for update`;
    if (!rows.length) throw new Error("Empty sighting batch for nonempty run");
    await move(tx, rows.map(row => row.id), restore);
    return rows.length;
  });
}
