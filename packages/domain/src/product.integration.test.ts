import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { listingFiltersQuerySchema, listingSearchQuerySchema, publicListingDetailResponseSchema } from "@nettiauto/schemas";
import { packRawEvidenceBatch, readRawEvidence, packLegacyImagesBatch, verifyLegacyImages, verifyRawEvidence } from "./storage";
import { compactNormalizedRows, readSnapshotNormalizedText } from "./normalized-storage";
import { mergeGalleryAssets, readGalleryAssets, readPublicGallery, storeGalleryAssets } from "./gallery-storage";
import {
  completeCrawlRun,
  sha256,
  moveSightingBatch,
  fillDetailColumnsBatch,
  inspectDetailBatch,
  packDetailBatch,
  getAdminCrawlerDiagnostics,
  getAnalyticsTimeSeries,
  loadFilterCatalog,
  getPriceResearch,
  getDatasetOverview,
  searchListings,
  parseNettiautoDetailPage,
  persistNettiautoDetailPage,
  persistSearchResultPage,
  parseNettiautoAjaxSearchResult,
  getPublicListingDetail,
  getListingSummaries,
  getSchedulableSourceSearchQueries,
  reserveCrawlRunDetailJobs,
  setSourceSearchQueriesPaused,
} from "./index";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const describeDatabase = testDatabaseUrl ? describe : describe.skip;

describeDatabase("PostgreSQL product integration", () => {
  if (!testDatabaseUrl) {
    return;
  }
  const databaseName = new URL(testDatabaseUrl).pathname.slice(1);
  if (!databaseName.includes("test")) {
    throw new Error("Integration tests require a database name containing 'test'.");
  }

  const sql = postgres(testDatabaseUrl, { max: 1, prepare: false });

  beforeAll(async () => {
    const [migrationTable] = await sql<{ relationName: string | null }[]>`
      select to_regclass('drizzle.__drizzle_migrations')::text as "relationName"
    `;
    if (!migrationTable?.relationName) {
      throw new Error("Test database migrations have not been applied.");
    }
  });

  beforeEach(async () => {
    await sql.unsafe(`
      truncate table
        listing_events,
        listing_images,
        listing_sightings,
        listing_snapshots,
        listings,
        raw_listing_records,
        source_fetches,
        crawl_runs,
        source_search_queries,
        reprocessing_runs,
        normalized_payloads,
        raw_listing_payloads
      restart identity cascade
    `);
  });

  afterAll(async () => {
    await sql`truncate storage_migration_progress cascade`;
    await sql.end({ timeout: 5 });
  });

  it("returns latest public summaries for only the saved IDs, including sold and missing-price cars", async () => {
    const queryId = await insertSourceQuery("current", "saved-summary");
    const runId = await insertRun(queryId, "current", "2026-08-03T10:00:00Z");
    const first = await insertObservation(runId, queryId, "current", "saved-a", "active", "2026-08-03T09:00:00Z", 12000);
    const second = await insertObservation(runId, queryId, "current", "saved-b", "sold", "2026-08-03T09:00:00Z", 0);
    await insertObservation(runId, queryId, "current", "not-saved", "active", "2026-08-03T09:00:00Z", 22000);
    await insertObservation(runId, queryId, "current", "saved-a", "active", "2026-08-04T09:00:00Z", 11000);
    const rows = await getListingSummaries(sql, [second, "00000000-0000-4000-8000-000000000099", first, first]);
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.listingId === first)).toMatchObject({ askingPriceEur: 11000, availability: "active" });
    expect(rows.find((row) => row.listingId === second)).toMatchObject({ observedSoldPriceEur: 0, availability: "sold" });
    expect(Object.keys(rows[0]!).sort()).toEqual(["askingPriceEur", "availability", "lastSeenAt", "listingId", "make", "mileageKm", "model", "observedSoldPriceEur", "yearModel"]);
  });

  it("keeps the most recent reduction, full count and coverage across pages and incomplete runs", async () => {
    const queryId = await insertSourceQuery("current", "reductions");
    const run = await insertRun(queryId, "current", "2026-08-15T10:00:00Z");
    for (const [day, price] of [["01", 15000], ["11", 10000], ["12", 0], ["13", 9700]] as const) {
      await insertObservation(run, queryId, "current", "recent", "active", `2026-08-${day}T09:00:00Z`, price);
    }
    await insertObservation(run, queryId, "current", "old", "active", "2026-08-01T09:00:00Z", 14000);
    await insertObservation(run, queryId, "current", "old", "active", "2026-08-02T09:00:00Z", 12000);
    await sql`update crawl_runs set is_complete = false where id = ${run}`;
    const query = listingSearchQuerySchema.parse({ availability: "current", sort: "priceReductionDesc" });
    const all = await searchListings(sql, query);
    expect(all.items.map((row) => row.priceReductionEur)).toEqual([2000, 300]);
    const recent = await searchListings(sql, { ...query, activity: "priceReduced" });
    expect(recent.items.map((row) => row.priceReductionEur)).toEqual([300]);
    expect(recent.coverage).toMatchObject({ completeness: "partial", sampleSize: 1 });
    const scoped = await searchListings(sql, { ...query, make: "Toyota", model: "Corolla", activity: "priceReduced", sort: "sourceUpdatedDesc" });
    expect(scoped.items).toEqual(recent.items);
    const beyond = await searchListings(sql, { ...query, page: 2 });
    expect(beyond.items).toEqual([]);
    expect(beyond.pagination.totalItems).toBe(2);
  });

  it("keeps makes and models separate in a shared catalog and calculates the mean from positive prices", async () => {
    const queryId = await insertSourceQuery("current", "catalog");
    const run = await insertRun(queryId, "current", "2026-08-03T10:00:00Z");
    for (const [i, price] of [10000, 10000, 16000, 0].entries()) {
      const id = await insertObservation(run, queryId, "current", "catalog-" + i, "active", "2026-08-03T09:00:00Z", price);
      if (i < 2) await sql`update listing_snapshots set make_source_label = 'Honda',
        model_source_label = ${i === 0 ? "Civic" : "Jazz"}, year_model = ${2015 + i} where listing_id = ${id}`;
    }
    const catalog = await loadFilterCatalog(sql);
    expect(catalog({})).toMatchObject({ makes: ["Honda", "Toyota"], models: [] });
    expect(catalog({ make: "Honda" })).toMatchObject({ models: ["Civic", "Jazz"], yearRange: { min: 2015, max: 2016 } });
    expect(catalog({ make: "Honda", model: "Civic" }).yearRange).toEqual({ min: 2015, max: 2015 });
    expect(catalog({ make: "Toyota" }).models).toEqual(["Corolla"]);
    expect(catalog({ make: "Toyota", model: "Civic" }).yearRange).toEqual({ min: null, max: null });
    const result = await getAnalyticsTimeSeries(sql, listingFiltersQuerySchema.parse({
      from: "2026-08-01", to: "2026-08-10", availability: "all",
    }));
    expect(result.marketOverTime[0]).toMatchObject({ askingPriceSampleSize: 3, averageAskingPriceEur: 12000,
      medianAskingPriceEur: 10000, averageObservedSoldPriceEur: null });
  });

  it("counts each first sold observation once across complete runs and respects earlier evidence outside the window", async () => {
    const sold = await insertSourceQuery("sold", "newly-sold");
    const current = await insertSourceQuery("current", "active-before-sale");
    const active = await insertRun(current, "current", "2026-07-01T10:00:00Z");
    await insertObservation(active, current, "current", "changed", "active", "2026-07-01T09:00:00Z", 12000);
    async function add(day: string, prices: Record<string, number>) {
      const run = await insertRun(sold, "sold", day + "T10:00:00Z");
      for (const [id, price] of Object.entries(prices)) {
        await insertObservation(run, sold, "sold", id, "sold", day + "T09:00:00Z", price);
      }
      return run;
    }
    await add("2026-07-02", { old: 30000 });
    const partial = await add("2026-07-22", { early: 5000 });
    await sql`update crawl_runs set is_complete = false, status = 'partial' where id = ${partial}`;
    await add("2026-08-03", { old: 19000, changed: 10000, unpriced: 0, early: 11000 });
    await add("2026-08-27", { changed: 9000, unpriced: 12000, recent: 10000, another: 16000, outside: 25000 });
    await add("2026-09-11", { recent: 8000, old: 17000 });

    const filters = { availability: "sold", interval: "month", from: "2026-07-01", to: "2026-09-30", priceMax: 20000 };
    const full = await getAnalyticsTimeSeries(sql, listingFiltersQuerySchema.parse(filters));
    expect(full.marketOverTime[0]).toMatchObject({ firstSeenSoldPriceSampleSize: null, averageFirstSeenSoldPriceEur: null });
    expect(full.marketOverTime[1]).toMatchObject({
      observedSoldPriceSampleSize: 4, firstSeenSoldPriceSampleSize: 3,
      medianFirstSeenSoldPriceEur: 10000, averageFirstSeenSoldPriceEur: 12000,
    });
    expect(full.marketOverTime[2]).toMatchObject({ firstSeenSoldPriceSampleSize: 0, medianFirstSeenSoldPriceEur: null });
    const narrow = await getAnalyticsTimeSeries(sql, listingFiltersQuerySchema.parse({
      ...filters, availability: "all", make: "Toyota", model: "Corolla", from: "2026-08-01",
    }));
    expect(narrow.marketOverTime[0]).toMatchObject({ firstSeenSoldPriceSampleSize: 3, averageFirstSeenSoldPriceEur: 12000 });
  });

  it("distinguishes an unobserved sold period from an observed zero", async () => {
    const currentQueryId = await insertSourceQuery("current", "current-test");
    const soldQueryId = await insertSourceQuery("sold", "sold-test");
    const currentRunOne = await insertRun(currentQueryId, "current", "2026-08-03T10:00:00Z");
    const soldRunOne = await insertRun(soldQueryId, "sold", "2026-08-03T11:00:00Z");
    const currentRunTwo = await insertRun(currentQueryId, "current", "2026-08-10T10:00:00Z");

    await insertObservation(currentRunOne, currentQueryId, "current", "active-1", "active", "2026-08-03T09:00:00Z", 20_000);
    await insertObservation(currentRunTwo, currentQueryId, "current", "active-1", "active", "2026-08-10T09:00:00Z", 25_000);
    await insertObservation(soldRunOne, soldQueryId, "sold", "sold-1", "sold", "2026-08-03T09:30:00Z", 18_000);

    const result = await getAnalyticsTimeSeries(
      sql,
      listingFiltersQuerySchema.parse({
        availability: "all",
        interval: "week",
        from: "2026-08-03",
        to: "2026-08-16",
      }),
    );

    expect(result.marketOverTime).toHaveLength(2);
    expect(result.marketOverTime[0]).toMatchObject({
      includesCurrentRun: true,
      includesSoldRun: true,
      activeCount: 1,
      soldCount: 1,
      medianAskingPriceEur: 20_000,
      averageAskingPriceEur: 20_000,
      averageObservedSoldPriceEur: 18_000,
    });
    expect(result.marketOverTime[1]).toMatchObject({
      includesCurrentRun: true,
      includesSoldRun: false,
      activeCount: 1,
      soldCount: null,
      medianAskingPriceEur: 25_000,
      averageObservedSoldPriceEur: null,
    });
  });

  it.each([{ make: "Toyota", model: "Corolla" }, {}])("counts a car once per period across repeat sightings and both crawl kinds (%j)", async (vehicle) => {
    const current = await insertSourceQuery("current", "period-current");
    const sold = await insertSourceQuery("sold", "period-sold");
    const augustCurrent = await insertRun(current, "current", "2026-08-20T10:00:00Z");
    const augustSold = await insertRun(sold, "sold", "2026-08-25T10:00:00Z");
    const octoberCurrent = await insertRun(current, "current", "2026-10-10T10:00:00Z");
    // Seen twice in one crawl at different prices, then sold within the same month.
    await insertObservation(augustCurrent, current, "current", "moved", "active", "2026-08-20T09:00:00Z", 12000);
    await insertObservation(augustCurrent, current, "current", "moved", "active", "2026-08-20T09:30:00Z", 11000);
    await insertObservation(augustSold, sold, "sold", "moved", "sold", "2026-08-25T09:00:00Z", 9000);
    await insertObservation(augustCurrent, current, "current", "stayed", "active", "2026-08-20T09:00:00Z", 20000);
    await insertObservation(octoberCurrent, current, "current", "stayed", "active", "2026-10-10T09:00:00Z", 15000);
    await insertObservation(octoberCurrent, current, "current", "unpriced", "active", "2026-10-10T09:00:00Z", 0);

    const { marketOverTime } = await getAnalyticsTimeSeries(sql, listingFiltersQuerySchema.parse({
      availability: "all", interval: "month", from: "2026-08-01", to: "2026-10-31", ...vehicle,
    }));
    expect(marketOverTime).toMatchObject([
      {
        bucket: "2026-08-01", listingCount: 2, sampleSize: 2, activeCount: 2, soldCount: 1, newListingCount: 2,
        askingPriceSampleSize: 2, averageAskingPriceEur: 15500, medianAskingPriceEur: 15500,
        observedSoldPriceSampleSize: 1, averageObservedSoldPriceEur: 9000, medianObservedSoldPriceEur: 9000,
      },
      {
        bucket: "2026-09-01", listingCount: 0, sampleSize: 0, activeCount: null, soldCount: null, newListingCount: 0,
        askingPriceSampleSize: 0, averageAskingPriceEur: null, medianAskingPriceEur: null,
        observedSoldPriceSampleSize: 0, averageObservedSoldPriceEur: null, medianObservedSoldPriceEur: null,
      },
      {
        bucket: "2026-10-01", listingCount: 2, sampleSize: 2, activeCount: 2, soldCount: null, newListingCount: 1,
        askingPriceSampleSize: 1, averageAskingPriceEur: 15000, medianAskingPriceEur: 15000,
        observedSoldPriceSampleSize: 0, averageObservedSoldPriceEur: null, medianObservedSoldPriceEur: null,
      },
    ]);
  });

  it("research uses historical attributes, excludes incomplete runs and never invents missing periods", async () => {
    const queryId = await insertSourceQuery("current", "research");
    const earlyRun = await insertRun(queryId, "current", "2023-06-15T10:00:00Z");
    const laterRun = await insertRun(queryId, "current", "2025-06-15T10:00:00Z");
    const listingId = await insertObservation(earlyRun, queryId, "current", "research-1", "active", "2023-06-15T09:00:00Z", 20000);
    await insertObservation(laterRun, queryId, "current", "research-1", "active", "2025-06-15T09:00:00Z", 15000);
    await sql`update listing_snapshots set mileage_km = 180000 where listing_id = ${listingId} and observed_at > '2025-01-01'`;
    const query = listingSearchQuerySchema.parse({ make: "Toyota", model: "Corolla", transmission: "Automatic", availability: "current", mileageMax: 120000, from: "2023-01-01", to: "2023-12-31" });
    const early = await getPriceResearch(sql, query);
    expect(early.summary).toMatchObject({ count: 1, median: 20000, medianMileage: 100000 });
    expect(early.evidence[0]).toMatchObject({ listingId, askingPriceEur: 20000, mileageKm: 100000 });
    const later = await getPriceResearch(sql, { ...query, from: "2025-01-01", to: "2025-12-31" });
    expect(later.summary.count).toBe(0);
    expect(later.coverage.completeness).toBe("complete");
    const missing = await getPriceResearch(sql, { ...query, from: "2022-01-01", to: "2022-12-31" });
    expect(missing.summary.median).toBeNull();
    expect(missing.coverage.completeness).toBe("unknown");
    await sql`update crawl_runs set is_complete = false where id = ${earlyRun}`;
    expect((await getPriceResearch(sql, query)).evidence).toEqual([]);
    const overview = await getDatasetOverview(sql);
    expect(overview.current).toBe(1);
    expect(overview.reduced).toBe(1);
    const reduced = await searchListings(sql, listingSearchQuerySchema.parse({ availability: "current", activity: "priceReduced", sort: "priceReductionDesc" }));
    expect(reduced.items.map((item) => item.listingId)).toEqual([listingId]);
    expect(reduced.items[0]?.priceReductionEur).toBe(5000);
    expect((await searchListings(sql, listingSearchQuerySchema.parse({ availability: "current", sort: "firstSeenDesc" }))).items[0]?.listingId).toBe(listingId);
    await sql`update crawl_runs set is_complete = true where id = ${earlyRun}`;
    for (let index = 1; index <= 5; index++) {
      await insertObservation(earlyRun, queryId, "current", `research-peer-${index}`, "active", "2023-06-15T09:00:00Z", 20000 + index * 1000);
      await insertObservation(laterRun, queryId, "current", `research-peer-${index}`, "active", "2025-06-15T09:00:00Z", 15000 + index * 1000);
    }
    expect((await getPriceResearch(sql, query)).summary).toMatchObject({ count: 6, median: 22500 });
    expect((await getPriceResearch(sql, { ...query, from: "2025-01-01", to: "2025-12-31" })).summary).toMatchObject({ count: 5, median: 18000 });
    await insertRun(queryId, "current", "2024-01-15T10:00:00Z");
    const trend = await getAnalyticsTimeSeries(sql, listingFiltersQuerySchema.parse({ availability: "current", interval: "month", from: "2023-06-01", to: "2024-02-01" }));
    expect(trend.marketOverTime.find((point) => point.bucket === "2023-07-01")).toMatchObject({ includesCurrentRun: false, activeCount: null, medianAskingPriceEur: null });
  });

  it.each([{ make: "Toyota", model: "Corolla" }, {}])("filters the snapshot valid at each sighting without falling back to an older matching snapshot (%j)", async (vehicle) => {
    const queryId = await insertSourceQuery("current", "historical-filter");
    const earlyRun = await insertRun(queryId, "current", "2026-08-03T10:00:00Z");
    const laterRun = await insertRun(queryId, "current", "2026-08-10T10:00:00Z");
    const listingId = await insertObservation(earlyRun, queryId, "current", "historical-filter-1", "active", "2026-08-03T09:00:00Z", 20000);
    await insertObservation(laterRun, queryId, "current", "historical-filter-1", "active", "2026-08-10T09:00:00Z", 18000);
    await sql`update listing_snapshots set mileage_km = 180000 where listing_id = ${listingId} and observed_at >= '2026-08-10'`;
    const result = await getAnalyticsTimeSeries(sql, listingFiltersQuerySchema.parse({
      availability: "current", ...vehicle, mileageMax: 120000,
      from: "2026-08-03", to: "2026-08-16", interval: "week",
    }));
    expect(result.marketOverTime).toHaveLength(2);
    expect(result.marketOverTime[0]).toMatchObject({ activeCount: 1, medianAskingPriceEur: 20000 });
    expect(result.marketOverTime[1]).toMatchObject({ activeCount: 0, medianAskingPriceEur: null, includesCurrentRun: true });
  });

  it("keeps historical reads and late detail refreshes intact across reversible compaction", async () => {
    const queryId = await insertSourceQuery("current", "compact-history");
    const run = await insertRun(queryId, "current", "2026-08-03T10:00:00Z");
    const id = await insertObservation(run, queryId, "current", "12345678", "active", "2026-08-03T09:00:00Z", 12000);
    const others: string[] = [];
    for (let i = 0; i < 8; i++) {
      others.push(await insertObservation(run, queryId, "current", "comparable-" + i, "active", "2026-08-03T09:00:00Z", 10000 + i));
    }
    const notes = Array.from({ length: 60 }, (_, i) => sha256("note" + i)).join(" ");
    const input = {
      crawlRunId: run, searchQueryId: queryId, sourceListingId: "12345678",
      sourceUrl: "https://example.invalid/car/12345678", responseStatus: 200,
      responseContentType: "text/html", responseBodyShape: "html_document" as const,
      responseBodySha256: null, responseBytes: null, durationMs: 1, requestHeaders: {},
      fetchedAt: new Date("2026-08-03T09:01:00Z"),
      parsedDetail: parseNettiautoDetailPage(`<div id="fullNote"><p>${notes}</p></div>`, { sourceListingId: "12345678" }),
    };
    const first = await persistNettiautoDetailPage(sql, input);
    const raw = await readRawEvidence(sql, first.rawListingRecordId!);
    const before = await getPublicListingDetail(sql, id);
    expect(before?.marketContext.comparableListings?.map(item => item.listingId)).toEqual(others.sort().slice(0, 6));
    const query = listingSearchQuerySchema.parse({ availability: "current", from: "2026-08-01", to: "2026-08-31" });
    const research = await getPriceResearch(sql, query);
    const filtered = { ...query, make: "Toyota", model: "Corolla", fuelType: "Hybrid", interval: "month" as const };
    const filteredResearch = await getPriceResearch(sql, filtered);
    const history = await getAnalyticsTimeSeries(sql, filtered);
    expect(filteredResearch.summary.count).toBe(9);
    expect(history.marketOverTime[0]).toMatchObject({ askingPriceSampleSize: 9, medianAskingPriceEur: 10004 });
    expect(await moveSightingBatch(sql, false, 5)).toBe(5);
    expect(await getAnalyticsTimeSeries(sql, filtered)).toEqual(history);
    expect(await getPriceResearch(sql, filtered)).toEqual(filteredResearch);
    expect(await getPriceResearch(sql, query)).toEqual(research);
    expect(await moveSightingBatch(sql, false)).toBe(4);
    expect(await getAnalyticsTimeSeries(sql, filtered)).toEqual(history);
    expect(await getPriceResearch(sql, filtered)).toEqual(filteredResearch);
    expect(await packDetailBatch(sql)).toMatchObject({ done: true, packed: 1 });
    expect(await packDetailBatch(sql)).toMatchObject({ done: true, packed: 0 });
    expect(await getPriceResearch(sql, query)).toEqual(research);
    expect(await getPublicListingDetail(sql, id)).toEqual(before);
    expect(await readRawEvidence(sql, first.rawListingRecordId!)).toEqual(raw);
    const later = await insertRun(queryId, "current", "2026-08-04T10:00:00Z");
    await persistNettiautoDetailPage(sql, { ...input, crawlRunId: later, fetchedAt: new Date("2026-08-04T09:01:00Z") });
    const refreshed = await getPublicListingDetail(sql, id);
    expect(await inspectDetailBatch(sql, false, null)).toMatchObject({ blocks: 1 });
    expect(await inspectDetailBatch(sql, true, null)).toMatchObject({ blocks: 1 });
    expect(await moveSightingBatch(sql, true)).toBe(9);
    expect(await getPublicListingDetail(sql, id)).toEqual(refreshed);
    expect(await readRawEvidence(sql, first.rawListingRecordId!)).toEqual(raw);
  });

  it("preserves earlier snapshots when detail enrichment arrives out of order", async () => {
    const queryId = await insertSourceQuery("current", "delayed-detail");
    const earlyRun = await insertRun(queryId, "current", "2023-06-15T10:00:00Z");
    const laterRun = await insertRun(queryId, "current", "2025-06-15T10:00:00Z");
    const listingId = await insertObservation(earlyRun, queryId, "current", "12345678", "active", "2023-06-15T09:00:00Z", 20000);
    await insertObservation(laterRun, queryId, "current", "12345678", "active", "2025-06-15T09:00:00Z", 15000);
    const input = {
      crawlRunId: earlyRun, searchQueryId: queryId, sourceListingId: "12345678",
      sourceUrl: "https://www.nettiauto.com/toyota/corolla/12345678", responseStatus: 200,
      responseContentType: "text/html", responseBodyShape: "html_document" as const,
      responseBodySha256: null, responseBytes: null, durationMs: 1, requestHeaders: {},
      fetchedAt: new Date("2023-06-15T09:01:00Z"),
      parsedDetail: parseNettiautoDetailPage('<html><body><div class="page-header__item_date-location">Päivitetty 15.06.2023 Helsinki ID 12345678</div></body></html>', { sourceListingId: "12345678" }),
    };
    await persistNettiautoDetailPage(sql, input);
    const snapshots = await sql`select asking_price_eur, observed_at, normalized_data from listing_snapshots where listing_id = ${listingId} order by observed_at`;
    expect(snapshots).toHaveLength(3);
    expect(snapshots[0]?.normalized_data).toEqual({});
    expect(snapshots[1]?.asking_price_eur).toBe(20000);
    expect(snapshots[1]?.normalized_data.detailParserVersion).toBeTruthy();
    expect(snapshots[2]?.asking_price_eur).toBe(15000);
    expect((await getPublicListingDetail(sql, listingId))?.listing.askingPriceEur).toBe(15000);
    await persistNettiautoDetailPage(sql, { ...input, fetchedAt: new Date("2025-06-15T09:01:00Z"), crawlRunId: laterRun });
    expect((await sql`select id from listing_snapshots where listing_id = ${listingId}`)).toHaveLength(4);
    expect((await getPublicListingDetail(sql, listingId))?.listing.askingPriceEur).toBe(15000);
  });

  describe("details from a car's own page", () => {
    const box = (label: string, value: string) => `<div class="vehicle-info-box">
      <span class="vehicle-info-box__vehicle-info">${label}</span><span class="vehicle-info-box__vehicle-det">${value}</span></div>`;
    const card = (id: string, price: number, status: string) => `<article class="listing-card" data-datalayer='${JSON.stringify({
      item_id: id, item_brand: "Volkswagen", item_variant: "Golf", item_year_model: 2016, item_power_type: "Diesel",
      item_mileage: 120000, item_vehicle_price: price, item_ad_status: status,
    })}'></article>`;

    async function crawl(id: string, at: string, price: number, kind: "current" | "sold" = "current") {
      const queryId = await insertSourceQuery(kind, `details-${kind}-${at}`);
      const runId = await insertRun(queryId, kind, at);
      await persistSearchResultPage(sql, {
        crawlRunId: runId, searchQueryId: queryId, crawlKind: kind, vehicleCategory: "passenger_car", pageNumber: 1,
        sourceUrl: "https://example.invalid/search", requestHeaders: {}, responseStatus: 200, responseContentType: "application/json",
        responseBodyShape: "ajax_json", responseBodySha256: null, responseBytes: null, durationMs: 1, fetchedAt: new Date(at),
        parsedPage: parseNettiautoAjaxSearchResult(
          JSON.stringify({ ad_listing_data: card(id, price, kind === "sold" ? "Myyty" : "Myynnissä"), current_page: 1, total_page: 1, total_ads: 1 }),
          { crawlKind: kind, pageNumber: 1 },
        ),
      });
      return { queryId, runId };
    }

    async function readOwnPage(id: string, at: string, run: { queryId: string; runId: string }, engine = "2,0 l, Diesel") {
      await persistNettiautoDetailPage(sql, {
        crawlRunId: run.runId, searchQueryId: run.queryId, sourceListingId: id,
        sourceUrl: `https://example.invalid/car/${id}`, responseStatus: 200, responseContentType: "text/html",
        responseBodyShape: "html_document", responseBodySha256: null, responseBytes: null, durationMs: 1, requestHeaders: {},
        fetchedAt: new Date(at),
        parsedDetail: parseNettiautoDetailPage(
          `<html><body>${box("Moottori", engine)}${box("Vaihteisto", "Manuaali")}${box("Korimalli", "Viistoperä")}</body></html>`,
          { sourceListingId: id },
        ),
      });
    }

    const find = async (filters: Record<string, string>) =>
      (await searchListings(sql, listingSearchQuerySchema.parse(filters))).items.map((car) => car.sourceListingId);

    it("keeps gearbox and body style when later search pages show the car again", async () => {
      const run = await crawl("20000001", "2026-08-01T09:00:00Z", 15000);
      await readOwnPage("20000001", "2026-08-01T09:05:00Z", run);
      expect(await find({ transmission: "Manual", bodyType: "Viistoperä" })).toEqual(["20000001"]);
      await crawl("20000001", "2026-08-08T09:00:00Z", 15000);
      expect(await find({ transmission: "Manual", bodyType: "Viistoperä" })).toEqual(["20000001"]);
      await crawl("20000001", "2026-08-15T09:00:00Z", 14000, "sold");
      expect(await find({ transmission: "Manual", bodyType: "Viistoperä", availability: "sold" })).toEqual(["20000001"]);
    });

    it("filters listings, research and price history by engine size", async () => {
      const small = await crawl("20000001", "2026-08-01T09:00:00Z", 9000);
      await readOwnPage("20000001", "2026-08-01T09:05:00Z", small, "1,6 l, Diesel");
      const large = await crawl("20000002", "2026-08-01T10:00:00Z", 15000);
      await readOwnPage("20000002", "2026-08-01T10:05:00Z", large, "2,0 l, Diesel");
      const electric = await crawl("20000003", "2026-08-01T11:00:00Z", 25000);
      await readOwnPage("20000003", "2026-08-01T11:05:00Z", electric, "Sähkö");
      // The next search page has no details, and history reads from it onward.
      for (const [id, hour, price] of [["20000001", "09", 9000], ["20000002", "10", 15000], ["20000003", "11", 25000]] as const) {
        await crawl(id, `2026-09-01T${hour}:00:00Z`, price);
      }

      expect(await find({ engineSizeMin: "1.6", engineSizeMax: "1.6" })).toEqual(["20000001"]);
      expect(await find({ engineSizeMin: "2" })).toEqual(["20000002"]);
      expect((await find({ engineSizeMax: "2.0" })).sort()).toEqual(["20000001", "20000002"]);

      const golf = { make: "Volkswagen", model: "Golf", availability: "current" };
      const research = await getPriceResearch(sql, listingSearchQuerySchema.parse(golf));
      expect(research.engines).toMatchObject([
        { label: "1.6", count: 1, median: 9000 },
        { label: "2.0", count: 1, median: 15000 },
      ]);
      const period = { from: "2026-09-01", to: "2026-09-30", interval: "month", engineSizeMin: "1.8" };
      for (const vehicle of [golf, { availability: "current" }]) {
        const { marketOverTime } = await getAnalyticsTimeSeries(sql, listingFiltersQuerySchema.parse({ ...vehicle, ...period }));
        expect(marketOverTime).toMatchObject([{ activeCount: 1, medianAskingPriceEur: 15000 }]);
        const historical = await getPriceResearch(sql, listingSearchQuerySchema.parse({ ...vehicle, ...period }));
        expect(historical.summary).toMatchObject({ count: 1, median: 15000 });
      }
    });

    it("fills details that earlier crawls dropped, without changing what was known before the car's page was read", async () => {
      await crawl("20000001", "2026-07-01T09:00:00Z", 16000);
      const run = await crawl("20000001", "2026-08-01T09:00:00Z", 15000);
      await readOwnPage("20000001", "2026-08-01T09:05:00Z", run);
      await crawl("20000001", "2026-08-08T09:00:00Z", 14000);
      const unread = await crawl("20000002", "2026-08-08T10:00:00Z", 12000);
      // Rows written before this change: no engine size, and details only next to the car's own page.
      await sql`update listing_snapshots set engine_size_l = null`;
      await sql`update listing_snapshots set transmission_source_label = null, body_type_source_label = null
        where not normalized_data ? 'detailParserVersion'`;
      expect(await find({ transmission: "Manual" })).toEqual([]);

      expect(await fillDetailColumnsBatch(sql, 1)).toEqual({ done: false, scanned: 1, filled: 2 });
      expect(await fillDetailColumnsBatch(sql, 1)).toEqual({ done: true, scanned: 0, filled: 0 });
      expect(await find({ transmission: "Manual", bodyType: "Viistoperä", engineSizeMin: "2", engineSizeMax: "2" })).toEqual(["20000001"]);
      expect(await sql`
        select s.engine_size_l::float8 as engine, s.transmission_source_label as gearbox, s.asking_price_eur as price
        from listing_snapshots s join listings l on l.id = s.listing_id
        where l.source_listing_id = '20000001' order by s.observed_at
      `).toEqual([
        { engine: null, gearbox: null, price: 16000 },
        { engine: null, gearbox: null, price: 15000 },
        { engine: 2, gearbox: "Manuaali", price: 15000 },
        { engine: 2, gearbox: "Manuaali", price: 14000 },
      ]);
      // A repeated pass changes nothing until another car's page is read.
      expect(await fillDetailColumnsBatch(sql, 10)).toEqual({ done: true, scanned: 1, filled: 0 });
      await readOwnPage("20000002", "2026-08-08T10:05:00Z", unread, "1,4 l, Bensiini");
      expect(await fillDetailColumnsBatch(sql, 10)).toEqual({ done: true, scanned: 2, filled: 0 });
    });
  });

  it.each(["current", "sold"] as const)("uses only positive %s prices in historical medians and sample sizes", async (kind) => {
    const queryId = await insertSourceQuery(kind, `usable-history-${kind}`);
    const availability = kind === "current" ? "active" : "sold";
    const run = await insertRun(queryId, kind, "2026-08-03T10:00:00Z");
    for (const price of [-100, 0, 10000, 20000]) {
      await insertObservation(run, queryId, kind, `price-${price}`, availability, "2026-08-03T09:00:00Z", price);
    }
    const emptyRun = await insertRun(queryId, kind, "2026-08-10T10:00:00Z");
    await insertObservation(emptyRun, queryId, kind, "price-0", availability, "2026-08-10T09:00:00Z", 0);
    // Exercise both query plans: a broad scope and a narrowed vehicle group.
    for (const vehicle of [{}, { make: "Toyota", model: "Corolla" }]) {
      const result = await getAnalyticsTimeSeries(sql, listingFiltersQuerySchema.parse({
        availability: kind, ...vehicle, interval: "week", from: "2026-08-03", to: "2026-08-16",
      }));
      const median = kind === "current" ? "medianAskingPriceEur" : "medianObservedSoldPriceEur";
      const sample = kind === "current" ? "askingPriceSampleSize" : "observedSoldPriceSampleSize";
      expect(result.marketOverTime[0]).toMatchObject({ listingCount: 4, [median]: 15000, [sample]: 2 });
      expect(result.marketOverTime[1]).toMatchObject({ listingCount: 1, [median]: null, [sample]: 0 });
    }
  });

  it("does not rank a zero-price listing below real comparable prices", async () => {
    const queryId = await insertSourceQuery("current", "unpriced-comparison");
    const runId = await insertRun(queryId, "current", "2026-08-03T10:00:00Z");
    const targetId = await insertObservation(runId, queryId, "current", "unpriced-target", "active", "2026-08-03T09:00:00Z", 0);
    for (let index = 0; index < 6; index++) {
      await insertObservation(runId, queryId, "current", `priced-peer-${index}`, "active", "2026-08-03T09:00:00Z", 20000);
    }
    const detail = await getPublicListingDetail(sql, targetId);
    expect(detail?.marketContext).toMatchObject({ sampleSize: 6, medianPriceEur: 20000, pricePercentile: null });
    expect(detail?.marketContext.comparableListings).toHaveLength(6);
  });

  it("places listings without a usable price after priced listings in either price sort", async () => {
    const queryId = await insertSourceQuery("current", "price-sort");
    const runId = await insertRun(queryId, "current", "2026-08-03T10:00:00Z");
    const unpriced = await insertObservation(runId, queryId, "current", "no-price", "active", "2026-08-03T09:00:00Z", 0);
    const cheaper = await insertObservation(runId, queryId, "current", "lower-price", "active", "2026-08-03T09:00:00Z", 10000);
    const dearer = await insertObservation(runId, queryId, "current", "higher-price", "active", "2026-08-03T09:00:00Z", 20000);

    const ascending = await searchListings(sql, listingSearchQuerySchema.parse({ availability: "current", sort: "priceAsc" }));
    expect(ascending.items.map((item) => item.listingId)).toEqual([cheaper, dearer, unpriced]);
    const descending = await searchListings(sql, listingSearchQuerySchema.parse({ availability: "current", sort: "priceDesc" }));
    expect(descending.items.map((item) => item.listingId)).toEqual([dearer, cheaper, unpriced]);
  });

  it("orders all research evidence before paging using the selected period's prices and attributes", async () => {
    const queryId = await insertSourceQuery("current", "research-order");
    const earlyRun = await insertRun(queryId, "current", "2026-08-03T10:00:00Z");
    const laterRun = await insertRun(queryId, "current", "2026-09-03T10:00:00Z");
    const cars: Array<{ id: string; early: number; latest: number }> = [];
    for (let index = 0; index < 28; index++) {
      const early = index === 0 ? 0 : 10000 + index * 100;
      const latest = index === 0 ? 0 : 40000 - index * 100;
      const sourceId = `ordered-${index}`;
      const id = await insertObservation(earlyRun, queryId, "current", sourceId, "active", "2026-08-03T09:00:00Z", early);
      await insertObservation(laterRun, queryId, "current", sourceId, "active", "2026-09-03T09:00:00Z", latest);
      cars.push({ id, early, latest });
    }
    for (const historical of [false, true]) {
      const query = listingSearchQuerySchema.parse({ availability: "current", ...(historical ? { from: "2026-08-01", to: "2026-08-31" } : {}) });
      const priceKey = historical ? "early" : "latest";
      for (const sort of ["priceAsc", "priceDesc"] as const) {
        const expected = cars.filter((car) => car[priceKey] > 0).sort((a, b) => (a[priceKey] - b[priceKey]) * (sort === "priceAsc" ? 1 : -1));
        const first = await getPriceResearch(sql, { ...query, sort, page: 1 });
        const second = await getPriceResearch(sql, { ...query, sort, page: 2 });
        expect(first.evidence.map((car) => car.listingId)).toEqual(expected.slice(0, 25).map((car) => car.id));
        expect(second.evidence.map((car) => car.listingId)).toEqual([...expected.slice(25).map((car) => car.id), cars[0]!.id]);
        expect(second.evidence.at(-1)?.askingPriceEur).toBeNull();
        expect(first.summary).toMatchObject({ count: 27, median: historical ? 11400 : 38600 });
        expect(first.coverage.sampleSize).toBe(28);
        expect(first.evidencePages).toBe(2);
      }
    }
  });

  it.each(["current", "sold"] as const)("keeps unpriced %s listings out of budget-filtered evidence and counts", async (kind) => {
    const queryId = await insertSourceQuery(kind, "budget-filter");
    const runId = await insertRun(queryId, kind, "2026-08-03T10:00:00Z");
    const availability = kind === "current" ? "active" : "sold";
    await insertObservation(runId, queryId, kind, "unpriced", availability, "2026-08-03T09:00:00Z", 0);
    const priced = await insertObservation(runId, queryId, kind, "within-budget", availability, "2026-08-03T09:00:00Z", 10000);
    await insertObservation(runId, queryId, kind, "over-budget", availability, "2026-08-03T09:00:00Z", 20000);
    const query = listingSearchQuerySchema.parse({ availability: kind, priceMin: 0, priceMax: 15000 });

    const listings = await searchListings(sql, query);
    expect(listings.items.map((item) => item.listingId)).toEqual([priced]);
    expect(listings.pagination.totalItems).toBe(1);
    const research = await getPriceResearch(sql, query);
    expect(research.evidence.map((item) => item.listingId)).toEqual([priced]);
    expect(research.coverage.sampleSize).toBe(1);
  });

  it("counts real price changes across missing prices without treating zero as a reduction", async () => {
    const queryId = await insertSourceQuery("current", "price-history");
    let listingId = "";
    for (const [day, price] of [["01", 20000], ["02", 0], ["03", 19000]] as const) {
      const runId = await insertRun(queryId, "current", `2026-08-${day}T10:00:00Z`);
      listingId = await insertObservation(runId, queryId, "current", "price-history", "active", `2026-08-${day}T09:00:00Z`, price);
    }
    const detail = await getPublicListingDetail(sql, listingId);
    expect(detail?.marketContext.recordedPriceChangeCount).toBe(1);
    expect(detail?.history.map((row) => row.askingPriceEur)).toEqual([20000, 0, 19000]);
  });

  it("preserves normalized JSON text, SQL projections and public details through compression", async () => {
    const queryId = await insertSourceQuery("current", "normalized-storage");
    const run = await insertRun(queryId, "current", "2026-08-03T10:00:00Z");
    const listingId = await insertObservation(run, queryId, "current", "compressed-1", "active", "2026-08-03T09:00:00Z", 20000);
    const [snapshot] = await sql`update listing_snapshots set normalized_data=
      '{"detailParserVersion":null,"sourceLocationLabel":"Helsinki","unknown":{"number":9007199254740993123456789,"decimal":1.2300},"vin":"EXACT","equipment":["A","B"]}'::jsonb
      where listing_id=${listingId} returning id, normalized_data::text as original`;
    const before = await getPublicListingDetail(sql, listingId);
    await sql.begin(async tx => { await compactNormalizedRows(tx, "listing_snapshots", [snapshot!.id]); });
    expect(await readSnapshotNormalizedText(sql, snapshot!.id)).toBe(snapshot!.original);
    expect(await getPublicListingDetail(sql, listingId)).toEqual(before);
    const [projection] = await sql`select normalized_data,normalized_payload_id from listing_snapshots where id=${snapshot!.id}`;
    expect(projection!.normalized_data).toEqual({detailParserVersion:null,sourceLocationLabel:"Helsinki"});
    await sql.begin(async tx => { await compactNormalizedRows(tx, "listing_snapshots", [snapshot!.id]); });
    expect((await sql`select count(*)::int as count from normalized_payloads`)[0]!.count).toBe(1);
    await sql`update normalized_payloads set content='broken'::bytea where id=${projection!.normalized_payload_id}`;
    await expect(readSnapshotNormalizedText(sql,snapshot!.id)).rejects.toThrow();
  });

  it("preserves gallery identities, microseconds and provenance across compaction and older/newer observations", async () => {
    const queryId=await insertSourceQuery("current","gallery-storage");
    const run=await insertRun(queryId,"current","2026-08-03T10:00:00Z");
    const listingId=await insertObservation(run,queryId,"current","gallery-1","active","2026-08-03T09:00:00Z",20000);
    const [raw]=await sql`select id from raw_listing_records limit 1`;
    await sql`insert into listing_image_assets(listing_id,asset_path,variant_mask,image_role,position,first_seen_at,last_seen_at,last_raw_listing_record_id)
      values(${listingId},'123/456/789.jpg',1,'original-role',null,'2026-08-03 09:00:00.123456+00','2026-08-03 09:00:00.123456+00',${raw!.id})`;
    const before=await readGalleryAssets(sql,listingId);
    const publicBefore=await readPublicGallery(sql,listingId);
    await sql.begin(async tx=>{await storeGalleryAssets(tx,listingId,await readGalleryAssets(tx,listingId));});
    expect(await readGalleryAssets(sql,listingId)).toEqual(before);
    expect(await readPublicGallery(sql,listingId)).toEqual(publicBefore);
    expect(await sql`select id from listing_image_assets`).toHaveLength(0);
    await sql.begin(async tx=>{await mergeGalleryAssets(tx,{listingId,rawListingRecordId:raw!.id,
      fetchedAt:new Date('2026-08-02T09:00:00Z'),assets:[{assetPath:'123/456/789.jpg',variantMask:2,imageRole:'older',position:5}]});});
    const [older]=await readGalleryAssets(sql,listingId);
    expect(older).toMatchObject({id:before[0]!.id,variant_mask:3,image_role:'original-role',position:null,last_seen_at:before[0]!.last_seen_at});
    await sql.begin(async tx=>{await mergeGalleryAssets(tx,{listingId,rawListingRecordId:raw!.id,
      fetchedAt:new Date('2026-08-04T09:00:00Z'),assets:[{assetPath:'123/456/789.jpg',variantMask:4,imageRole:null,position:0}]});});
    expect((await readGalleryAssets(sql,listingId))[0]).toMatchObject({id:before[0]!.id,variant_mask:7,image_role:null,position:0,first_seen_at:older!.first_seen_at});
    expect((await sql`select raw_listing_record_id from listing_gallery_sources where listing_id=${listingId}`)[0]!.raw_listing_record_id).toBe(raw!.id);
    await expect(sql`insert into listing_gallery_sources(listing_id,raw_listing_record_id) values(${listingId},gen_random_uuid())`).rejects.toThrow();
  });

  it("reserves every detail candidate when the per-run limit is zero", async () => {
    const queryId = await insertSourceQuery("current", "unlimited-detail-test");
    const [run] = await sql<{ id: string }[]>`
      insert into crawl_runs (
        source, search_query_id, crawl_kind, vehicle_category, status, started_at
      ) values ('nettiauto', ${queryId}, 'current', 'passenger_car', 'running', now())
      returning id
    `;
    if (!run) throw new Error("Failed to create test Crawl Run.");

    expect(await reserveCrawlRunDetailJobs(sql, run.id, 30, 0)).toBe(30);
    expect(await reserveCrawlRunDetailJobs(sql, run.id, 30, 0)).toBe(30);
    expect(await reserveCrawlRunDetailJobs(sql, run.id, 0, 0)).toBe(0);
    const [reserved] = await sql<{ count: number }[]>`
      select detail_jobs_scheduled as count from crawl_runs where id = ${run.id}
    `;
    expect(reserved?.count).toBe(60);

    await sql`update crawl_runs set status = 'completed' where id = ${run.id}`;
    expect(await reserveCrawlRunDetailJobs(sql, run.id, 30, 0)).toBe(0);
  });

  it("enforces detail budgets and excludes administratively paused queries", async () => {
    const queryId = await insertSourceQuery("current", "budget-test");
    const [run] = await sql<{ id: string }[]>`
      insert into crawl_runs (
        source, search_query_id, crawl_kind, vehicle_category, status, started_at
      ) values ('nettiauto', ${queryId}, 'current', 'passenger_car', 'running', now())
      returning id
    `;
    if (!run) throw new Error("Failed to create test Crawl Run.");

    expect(await reserveCrawlRunDetailJobs(sql, run.id, 4, 5)).toBe(4);
    expect(await reserveCrawlRunDetailJobs(sql, run.id, 4, 5)).toBe(1);
    expect(await reserveCrawlRunDetailJobs(sql, run.id, 1, 5)).toBe(0);
    await sql`
      update crawl_runs
      set status = 'partial', finished_at = now(), failure_reason = 'integration_test'
      where id = ${run.id}
    `;

    await setSourceSearchQueriesPaused(sql, {
      crawlKind: "current",
      pausedUntil: new Date(Date.now() + 60_000),
      reason: "integration_test",
    });
    expect(await getSchedulableSourceSearchQueries(sql, { force: true })).toEqual([]);

    await setSourceSearchQueriesPaused(sql, {
      crawlKind: "current",
      pausedUntil: null,
      reason: null,
    });
    expect(await getSchedulableSourceSearchQueries(sql, { force: true })).toHaveLength(1);
  });

  it("computes listing market context and data-quality coverage from PostgreSQL", async () => {
    const observationDay = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const queryId = await insertSourceQuery("current", "context-test");
    const runId = await insertRun(queryId, "current", `${observationDay}T10:00:00Z`);
    const listingId = await insertObservation(runId, queryId, "current", "context-1", "active", `${observationDay}T09:00:00Z`, 20_000);
    await insertObservation(runId, queryId, "current", "context-2", "active", `${observationDay}T09:01:00Z`, 18_000);
    await insertObservation(runId, queryId, "current", "context-3", "active", `${observationDay}T09:02:00Z`, 22_000);
    await sql`
      update listing_snapshots
      set normalized_data = jsonb_build_object('detailParserVersion', 'integration-test')
      where id = (select latest_snapshot_id from listings where id = ${listingId})
    `;

    const detail = await getPublicListingDetail(sql, listingId);
    expect(detail?.marketContext).toMatchObject({
      priceBasis: "asking",
      sampleSize: 2,
      medianPriceEur: 20_000,
      pricePercentile: null,
      observedDays: 1,
      recordedPriceChangeCount: 0,
    });

    const diagnostics = await getAdminCrawlerDiagnostics(sql);
    expect(diagnostics.dataQuality).toMatchObject({
      totalListings: 3,
      detailEnrichedListings: 1,
      rawRecordsLast30Days: 3,
      failedRawRecordsLast30Days: 0,
    });
    expect(diagnostics.dataQuality.parserVersions).toContainEqual({
      parserVersion: "integration-test",
      recordCount: 3,
      failedCount: 0,
      latestCapturedAt: `${observationDay} 09:02:00+00`,
    });
    expect(diagnostics.dataQuality.fieldCoverage.find((field) => field.field === "Fuel type"))
      .toMatchObject({ presentCount: 3, percentage: 100 });
  });

  it("completes idempotently and reconciles missing current listings across complete runs", async () => {
    const queryId = await insertSourceQuery("current", "lifecycle-test");
    const priorRunId = await insertRun(queryId, "current", "2026-08-01T10:00:00Z");
    const listingId = await insertObservation(
      priorRunId,
      queryId,
      "current",
      "missing-1",
      "active",
      "2026-08-01T09:00:00Z",
      20_000,
    );

    const staleRunId = await insertRunningRun(queryId, "2026-08-08T10:00:00Z", 1, 0);
    await insertSuccessfulPage(staleRunId, queryId, "2026-08-08T10:01:00Z");
    const staleResult = await completeCrawlRun(sql, {
      crawlRunId: staleRunId,
      cause: { kind: "source_exhausted" },
    });
    expect(staleResult).toMatchObject({
      status: "completed",
      changed: true,
      listingAvailabilityReconciled: 1,
    });
    expect(await listingAvailability(listingId)).toBe("stale");

    const removedRunId = await insertRunningRun(queryId, "2026-08-15T10:00:00Z", 1, 0);
    await insertSuccessfulPage(removedRunId, queryId, "2026-08-15T10:01:00Z");
    const removedResult = await completeCrawlRun(sql, {
      crawlRunId: removedRunId,
      cause: { kind: "source_exhausted" },
    });
    expect(removedResult).toMatchObject({
      status: "completed",
      changed: true,
      listingAvailabilityReconciled: 1,
    });
    expect(await listingAvailability(listingId)).toBe("removed");

    expect(
      await completeCrawlRun(sql, {
        crawlRunId: removedRunId,
        cause: { kind: "source_failure", reason: "late_retry" },
      }),
    ).toMatchObject({ status: "completed", changed: false, listingAvailabilityReconciled: 0 });
  });

  it("keeps legacy private detail keys outside the Product API response", async () => {
    const queryId = await insertSourceQuery("current", "privacy-test");
    const runId = await insertRun(queryId, "current", "2026-08-03T10:00:00Z");
    const listingId = await insertObservation(
      runId,
      queryId,
      "current",
      "privacy-1",
      "active",
      "2026-08-03T09:00:00Z",
      20_000,
    );
    await sql`
      update listing_snapshots
      set normalized_data = jsonb_build_object(
        'registrationNumber', 'ABC-123',
        'vin', 'PRIVATE-VIN',
        'additionalSourceFields', jsonb_build_array(
          jsonb_build_object('label', 'Unreviewed', 'value', 'private')
        )
      )
      where listing_id = ${listingId}
    `;
    await sql`
      insert into listing_details (
        listing_id,
        source_parser_version,
        normalization_schema_version,
        source_raw_listing_record_id,
        source_fetch_id,
        fetched_at,
        vin,
        normalized_data
      )
      select
        ${listingId},
        'nettiauto-detail-v4',
        'nettiauto-detail-v4',
        raw_record.id,
        raw_record.source_fetch_id,
        now(),
        'PRIVATE-V4-VIN',
        jsonb_build_object(
          'detailParserVersion', 'nettiauto-detail-v4',
          'registrationNumber', 'ABC-123',
          'vin', 'PRIVATE-V4-VIN'
        )
      from raw_listing_records raw_record
      where raw_record.source_listing_id = 'privacy-1'
      order by raw_record.captured_at desc
      limit 1
    `;

    const detail = await getPublicListingDetail(sql, listingId);
    expect(detail?.vehicleDetails).toMatchObject({ registrationNumber: "ABC-123" });
    expect(detail?.vehicleDetails).not.toHaveProperty("vin");
    expect(detail?.vehicleDetails).not.toHaveProperty("additionalSourceFields");
    expect(publicListingDetailResponseSchema.safeParse(detail).success).toBe(true);
  });

  it("updates only listing provenance when missing v2 details become available", async () => {
    const queryId = await insertSourceQuery("current", "storage-provenance");
    const runId = await insertRun(queryId, "current", "2026-08-03T10:00:00Z");
    const listingId = await insertObservation(runId, queryId, "current", "provenance-1", "active", "2026-08-03T09:00:00Z", 20000);
    const before = await getPublicListingDetail(sql, listingId);
    expect(before?.listing.sourceAttribution.observedDataLabel).toBe("Search Result Data");
    await sql`insert into listing_details(listing_id,source_parser_version,normalization_schema_version,
      source_raw_listing_record_id,source_fetch_id,fetched_at,normalized_data)
      select ${listingId},'nettiauto-detail-v2','nettiauto-detail-v4',id,source_fetch_id,captured_at,
        '{"detailParserVersion":"nettiauto-detail-v2"}'::jsonb from raw_listing_records where source_listing_id='provenance-1'`;
    const after = await getPublicListingDetail(sql, listingId);
    expect(after?.listing).toEqual({ ...before!.listing, sourceAttribution: {
      ...before!.listing.sourceAttribution, observedDataLabel: "Search Result and Detail Page Data",
    } });
    expect(after?.history).toEqual(before?.history);
    expect(after?.imageMetadata).toEqual(before?.imageMetadata);
  });

  it("preserves raw evidence and API images across resumable compression", async () => {
    const queryId = await insertSourceQuery("current", "storage-test");
    const runId = await insertRun(queryId, "current", "2026-08-03T10:00:00Z");
    const listingId = await insertObservation(runId, queryId, "current", "storage-1", "active", "2026-08-03T09:00:00Z", 20000);
    const [raw] = await sql<{ id: string }[]>`select id from raw_listing_records where source_listing_id='storage-1'`;
    await sql`update raw_listing_records set source_payload = '{"number":900719925474099312345,"text":"ää😀"}'::jsonb,
      source_html_fragment = '<p>original &amp; 😀</p>' where id=${raw!.id}`;
    const evidence = await readRawEvidence(sql, raw!.id);
    await sql`insert into listing_images(listing_id,source,image_url,image_role,position,width,height,first_seen_at,last_seen_at,last_raw_listing_record_id)
      values (${listingId},'nettiauto','https://images.nettiauto.com/live/2026/08/03/abc-large.jpg','gallery',0,1200,800,now(),now(),${raw!.id}),
      (${listingId},'nettiauto','https://images.nettiauto.com/live/2026/08/03/abc-large.webp','gallery',0,1200,800,now(),now(),${raw!.id}),
      (${listingId},'nettiauto','https://example.invalid/unrecognized.png',null,null,null,null,now(),now(),null)`;
    const before = await getPublicListingDetail(sql, listingId);
    expect(before?.imageMetadata).toHaveLength(1);
    expect(before?.imageMetadata[0]).toMatchObject({ width: 1200, height: 800 });
    expect(before?.imageMetadata[0]?.fallbackImageUrls).toHaveLength(1);
    expect((await packLegacyImagesBatch(sql, 1)).status).toBe("running");
    expect(await getPublicListingDetail(sql, listingId)).toEqual(before);
    expect((await packLegacyImagesBatch(sql, 1)).status).toBe("ready");
    expect(await verifyLegacyImages(sql)).toBe(3);
    await expect(sql`update listing_images set width=1 where listing_id=${listingId}`).rejects.toThrow("read-only");
    expect(await getPublicListingDetail(sql, listingId)).toEqual(before);
    expect((await packRawEvidenceBatch(sql, 1)).migratedCount).toBe(1);
    expect((await packRawEvidenceBatch(sql, 1)).status).toBe("completed");
    expect((await packRawEvidenceBatch(sql, 1)).migratedCount).toBe(1);
    expect(await readRawEvidence(sql, raw!.id)).toEqual(evidence);
    expect(await verifyRawEvidence(sql)).toMatchObject({ records: 1, bundles: 1 });
    await sql`update raw_listing_records set payload_index=99 where id=${raw!.id}`;
    await expect(verifyRawEvidence(sql)).rejects.toThrow("Invalid raw evidence references");
    await expect(readRawEvidence(sql, raw!.id)).rejects.toThrow("bundle index missing");
    await sql`update raw_listing_records set payload_index=0 where id=${raw!.id}`;
    await expect(sql`update raw_listing_records set source_payload='{}', payload_digest=null, payload_index=null where id=${raw!.id}`).rejects.toThrow("read-only");
    expect(await getPublicListingDetail(sql, listingId)).toEqual(before);
    // Prove the completed reader does not need the old relation.
    await sql`alter table listing_images rename to listing_images_rehearsal_hidden`;
    try {
      expect(await getPublicListingDetail(sql, listingId)).toEqual(before);
    } finally {
      await sql`alter table listing_images_rehearsal_hidden rename to listing_images`;
    }
  });

  it("rolls back payload replacement and its checkpoint together on failure", async () => {
    const queryId = await insertSourceQuery("current", "storage-rollback");
    const runId = await insertRun(queryId, "current", "2026-08-03T10:00:00Z");
    await insertObservation(runId, queryId, "current", "rollback-1", "active", "2026-08-03T09:00:00Z", 20000);
    await sql.unsafe(`create function fail_storage_test() returns trigger language plpgsql as $$ begin raise exception 'injected failure'; end $$`);
    await sql`create trigger fail_storage_test before update on raw_listing_records for each row execute function fail_storage_test()`;
    try {
      await expect(packRawEvidenceBatch(sql, 1)).rejects.toThrow("injected failure");
      const [state] = await sql`select (select count(*) from storage_migration_progress)::int as progress,
        (select count(*) from raw_listing_payloads)::int as bundles,
        (select count(*) from raw_listing_records where source_payload is not null)::int as inline`;
      expect(state).toEqual({ progress: 0, bundles: 0, inline: 1 });
    } finally {
      await sql`drop trigger fail_storage_test on raw_listing_records`;
      await sql`drop function fail_storage_test()`;
    }
    expect((await packRawEvidenceBatch(sql, 10)).status).toBe("completed");
  });

  it("rescans late inline rows below the UUID cursor before completing", async () => {
    const queryId = await insertSourceQuery("current", "storage-late-row");
    const runId = await insertRun(queryId, "current", "2026-08-03T10:00:00Z");
    await insertObservation(runId, queryId, "current", "first-1", "active", "2026-08-03T09:00:00Z", 20000);
    expect((await packRawEvidenceBatch(sql, 1)).status).toBe("running");
    await sql`insert into raw_listing_records(id,source,source_listing_id,crawl_run_id,source_fetch_id,record_kind,
      source_payload,source_payload_sha256,parser_version,parser_status,captured_at)
      select '00000000-0000-0000-0000-000000000001',source,'late-1',crawl_run_id,source_fetch_id,record_kind,
        '{}'::jsonb,sha256('late-hash'::bytea),parser_version,parser_status,captured_at from raw_listing_records limit 1`;
    expect(await packRawEvidenceBatch(sql, 1)).toMatchObject({ status: "running", cursorId: null, migratedCount: 1 });
    expect(await packRawEvidenceBatch(sql, 10)).toMatchObject({ status: "completed", migratedCount: 2 });
    expect(await readRawEvidence(sql, "00000000-0000-0000-0000-000000000001")).toEqual(["{}", null]);
  });

  it("refuses the image reader switch if a legacy row changes after packing", async () => {
    const queryId = await insertSourceQuery("current", "storage-mismatch");
    const runId = await insertRun(queryId, "current", "2026-08-03T10:00:00Z");
    const listingId = await insertObservation(runId, queryId, "current", "mismatch-1", "active", "2026-08-03T09:00:00Z", 20000);
    await sql`insert into listing_images(listing_id,source,image_url,first_seen_at,last_seen_at)
      values (${listingId},'nettiauto','https://example.invalid/original',now(),now())`;
    await packLegacyImagesBatch(sql, 10);
    await sql`update listing_images set width=999 where listing_id=${listingId}`;
    await expect(verifyLegacyImages(sql)).rejects.toThrow("preservation verification failed");
    const [state] = await sql`select status from storage_migration_progress where stage='legacy_images'`;
    expect(state?.status).toBe("ready");
  });

  async function insertSourceQuery(crawlKind: "current" | "sold", searchHash: string) {
    const [row] = await sql<{ id: string }[]>`
      insert into source_search_queries (
        source, vehicle_category, crawl_kind, entry_path, source_search_hash,
        query_params, enabled, priority, target_cadence_interval
      ) values (
        'nettiauto', 'passenger_car', ${crawlKind}, '/test', ${searchHash},
        '{}'::jsonb, true, 10, interval '1 day'
      ) returning id
    `;
    if (!row) throw new Error("Failed to create test Source Search Query.");
    return row.id;
  }

  async function insertRun(searchQueryId: string, crawlKind: "current" | "sold", finishedAt: string) {
    const [row] = await sql<{ id: string }[]>`
      insert into crawl_runs (
        source, search_query_id, crawl_kind, vehicle_category, status,
        started_at, finished_at, expected_page_count, fetched_page_count,
        source_total_ads, is_complete
      ) values (
        'nettiauto', ${searchQueryId}, ${crawlKind}, 'passenger_car', 'completed',
        ${finishedAt}::timestamptz - interval '5 minutes', ${finishedAt}, 1, 1, 1, true
      ) returning id
    `;
    if (!row) throw new Error("Failed to create test Crawl Run.");
    return row.id;
  }

  async function insertRunningRun(
    searchQueryId: string,
    startedAt: string,
    expectedPageCount: number,
    sourceTotalAds: number,
  ) {
    const [row] = await sql<{ id: string }[]>`
      insert into crawl_runs (
        source, search_query_id, crawl_kind, vehicle_category, status,
        started_at, expected_page_count, source_total_ads
      ) values (
        'nettiauto', ${searchQueryId}, 'current', 'passenger_car', 'running',
        ${startedAt}, ${expectedPageCount}, ${sourceTotalAds}
      ) returning id
    `;
    if (!row) throw new Error("Failed to create running test Crawl Run.");
    return row.id;
  }

  async function insertSuccessfulPage(crawlRunId: string, searchQueryId: string, fetchedAt: string) {
    await sql`
      insert into source_fetches (
        crawl_run_id, search_query_id, source, fetch_kind, page_number,
        source_url, request_headers, response_status, response_body_shape, fetched_at
      ) values (
        ${crawlRunId}, ${searchQueryId}, 'nettiauto', 'search_result_page', 1,
        'https://example.invalid/test', '{}'::jsonb, 200, 'ajax_json', ${fetchedAt}
      )
    `;
  }

  async function listingAvailability(listingId: string) {
    const [row] = await sql<{ availability: string }[]>`
      select current_availability as availability
      from listings
      where id = ${listingId}
    `;
    return row?.availability ?? null;
  }

  async function insertObservation(
    crawlRunId: string,
    searchQueryId: string,
    crawlKind: "current" | "sold",
    sourceListingId: string,
    availability: "active" | "sold",
    observedAt: string,
    priceEur: number,
  ) {
    const [pageRow] = await sql<{ pageNumber: number }[]>`
      select (coalesce(max(page_number), 0) + 1)::int as "pageNumber"
      from source_fetches
      where crawl_run_id = ${crawlRunId}
    `;
    const pageNumber = pageRow?.pageNumber ?? 1;
    const [fetchRow] = await sql<{ id: string }[]>`
      insert into source_fetches (
        crawl_run_id, search_query_id, source, fetch_kind, page_number,
        source_url, request_headers, response_status, response_body_shape, fetched_at
      ) values (
        ${crawlRunId}, ${searchQueryId}, 'nettiauto', 'search_result_page', ${pageNumber},
        'https://example.invalid/test', '{}'::jsonb, 200, 'ajax_json', ${observedAt}
      ) returning id
    `;
    if (!fetchRow) throw new Error("Failed to create test Source Fetch.");

    const [rawRow] = await sql<{ id: string }[]>`
      insert into raw_listing_records (
        source, source_listing_id, crawl_run_id, source_fetch_id, record_kind,
        source_payload, source_payload_sha256, parser_version, parser_status, captured_at
      ) values (
        'nettiauto', ${sourceListingId}, ${crawlRunId}, ${fetchRow.id}, 'search_result_card',
        '{}'::jsonb, sha256(convert_to(${`${crawlRunId}-${sourceListingId}`},'UTF8')), 'integration-test', 'parsed', ${observedAt}
      ) returning id
    `;
    if (!rawRow) throw new Error("Failed to create test Raw Listing Record.");

    const [listingRow] = await sql<{ id: string }[]>`
      insert into listings (
        source, source_listing_id, vehicle_category, current_availability,
        availability_last_confirmed_at, first_seen_at, last_seen_at, last_raw_listing_record_id
      ) values (
        'nettiauto', ${sourceListingId}, 'passenger_car', ${availability},
        ${observedAt}, ${observedAt}, ${observedAt}, ${rawRow.id}
      )
      on conflict (source, source_listing_id) do update set
        last_seen_at = excluded.last_seen_at,
        last_raw_listing_record_id = excluded.last_raw_listing_record_id
      returning id
    `;
    if (!listingRow) throw new Error("Failed to create test Listing.");

    const [snapshotRow] = await sql<{ id: string }[]>`
      insert into listing_snapshots (
        listing_id, raw_listing_record_id, parser_version, observed_at, availability,
        asking_price_eur, observed_sold_price_eur, mileage_km, year_model,
        make_source_label, model_source_label, fuel_type_source_label,
        transmission_source_label, normalized_data, change_hash
      ) values (
        ${listingRow.id}, ${rawRow.id}, 'integration-test', ${observedAt}, ${availability},
        ${availability === "active" ? priceEur : null},
        ${availability === "sold" ? priceEur : null},
        100000, 2020, 'Toyota', 'Corolla', 'Hybrid', 'Automatic',
        '{}'::jsonb, ${`${crawlRunId}-${sourceListingId}`}
      ) returning id
    `;
    if (!snapshotRow) throw new Error("Failed to create test Listing Snapshot.");
    await sql`update listings set latest_snapshot_id = ${snapshotRow.id} where id = ${listingRow.id}`;
    await sql`
      insert into listing_sightings (
        listing_id, crawl_run_id, search_query_id, source_fetch_id, raw_listing_record_id,
        crawl_kind, seen_at, page_number
      ) values (
        ${listingRow.id}, ${crawlRunId}, ${searchQueryId}, ${fetchRow.id}, ${rawRow.id},
        ${crawlKind}, ${observedAt}, ${pageNumber}
      )
    `;
    return listingRow.id;
  }
});
