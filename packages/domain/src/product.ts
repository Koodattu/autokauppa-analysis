import type postgres from "postgres";
import { selectedSightingsSql } from "./closed-sightings";
import { categorySql, normalizeVehicleCategory } from "./vehicle-categories";
import { readPublicGallery } from "./gallery-storage";
import { readLegacyPublicImages } from "./storage";
import { decodeNormalizedData, type NormalizedReference } from "./normalized-storage";
import {
  MAX_LISTING_PAGE,
  savedListingIdsSchema,
  type ListingSummary,
  type AdminCrawlerDiagnosticsResponse,
  type AdminCrawlerStatusResponse,
  type AnalyticsSnapshotResponse,
  type AnalyticsTimeSeriesResponse,
  type AnalyticsTrendResponse,
  type CoverageMetadata,
  type FilterMetadata,
  type ListingSearchResponse,
  type ListingTableItem,
  type ListingFiltersQuery,
  type ListingSearchQuery,
  type MarketOverviewResponse,
  type MarketOverTimePoint,
  type PriceByFuelTypePoint,
  type PriceByMileageBucketPoint,
  type PriceByTransmissionPoint,
  type PriceByYearPoint,
  type PublicListingDetailResponse,
  type PublicVehicleDetails,
} from "@nettiauto/schemas";
import {
  selectCompactPublicListingImages,
  preferArchivedHero,
  selectPublicListingImages,
  type StoredListingHeroImage,
} from "./listing-images";

export type {
  AdminCrawlerDiagnosticsResponse,
  AdminCrawlerStatusResponse,
  AnalyticsSnapshotResponse,
  AnalyticsTimeSeriesResponse,
  AnalyticsTrendResponse,
  CoverageMetadata,
  FilterMetadata,
  ListingSearchResponse,
  ListingTableItem,
  MarketOverviewResponse,
  MarketOverTimePoint,
  PriceByFuelTypePoint,
  PriceByMileageBucketPoint,
  PriceByTransmissionPoint,
  PriceByYearPoint,
  PublicListingDetailResponse,
  PublicVehicleDetails,
} from "@nettiauto/schemas";

type Sql = postgres.Sql<Record<string, unknown>>;
type SqlParameter = string | number | boolean | Date | null;
const ANALYTICS_MAX_MILEAGE_KM = 2_000_000;
const ANALYTICS_MILEAGE_BUCKET_KM = 25_000;
const ANALYTICS_DEFAULT_TREND_LOOKBACK_DAYS = 365;

export async function getFilterMetadata(
  sql: Sql,
  filters: Partial<ListingFiltersQuery> = {},
): Promise<FilterMetadata> {
  const catalog = await loadFilterCatalog(sql);
  return catalog(filters);
}

export async function getAnalyticsTrend(
  sql: Sql,
  filters: ListingFiltersQuery,
): Promise<AnalyticsTrendResponse> {
  const [snapshot, timeSeries] = await Promise.all([
    getAnalyticsSnapshot(sql, filters),
    getAnalyticsTimeSeries(sql, filters),
  ]);

  return {
    ...snapshot,
    charts: {
      marketOverTime: timeSeries.marketOverTime,
      ...snapshot.charts,
    },
  };
}

export async function getAnalyticsSnapshot(
  sql: Sql,
  filters: ListingFiltersQuery,
): Promise<AnalyticsSnapshotResponse> {
  const summaryAndCoverage = await getSummaryAndCoverage(sql, filters);
  const priceByYear = await getPriceByYear(sql, filters);
  const priceByMileageBucket = await getPriceByMileageBucket(sql, filters);
  const priceByFuelType = await getPriceByFuelType(sql, filters);
  const priceByTransmission = await getPriceByTransmission(sql, filters);
  const { summary, coverage } = summaryAndCoverage;
  const analyticsCoverage: CoverageMetadata = {
    ...coverage,
    dataSource:
      priceByTransmission.length > 0 ? "search_and_detail_data" : coverage.dataSource,
  };

  return {
    appliedFilters: filters,
    coverage: analyticsCoverage,
    summary,
    charts: {
      priceByYear,
      priceByMileageBucket,
      priceByFuelType,
      priceByTransmission,
    },
  };
}

export async function getAnalyticsTimeSeries(
  sql: Sql,
  filters: ListingFiltersQuery,
): Promise<AnalyticsTimeSeriesResponse> {
  return {
    appliedFilters: filters,
    marketOverTime: await getMarketOverTime(sql, filters),
  };
}

export async function getMarketOverview(
  sql: Sql,
  query: ListingSearchQuery,
): Promise<MarketOverviewResponse> {
  const [filters, summaryAndCoverage] = await Promise.all([
    getFilterMetadata(sql, query),
    getSummaryAndCoverage(sql, query),
  ]);
  const listings = await searchListings(sql, query, {
    coverage: summaryAndCoverage.coverage,
  });
  return {
    filters,
    analytics: emptyAnalyticsTrend(query, summaryAndCoverage),
    listings,
  };
}

export async function getListingSummaries(sql: Sql, ids: string[]): Promise<ListingSummary[]> {
  const validated = savedListingIdsSchema.parse(ids);
  return sql<ListingSummary[]>`
    select l.id as "listingId", s.make_source_label as make, s.model_source_label as model,
      s.year_model as "yearModel", l.current_availability as availability,
      s.asking_price_eur as "askingPriceEur", s.observed_sold_price_eur as "observedSoldPriceEur",
      s.mileage_km as "mileageKm", l.last_seen_at::text as "lastSeenAt"
    from listings l join listing_snapshots s on s.id = l.latest_snapshot_id
    where l.id in ${sql(validated)}
  `;
}

export async function searchListings(
  sql: Sql,
  query: ListingSearchQuery,
  options: { coverage?: CoverageMetadata } = {},
): Promise<ListingSearchResponse> {
  const recent = query.activity === "priceReduced";
  const rankDrops = recent || query.sort === "priceReductionDesc";
  const filters = recent ? { ...query, activity: undefined } : query;
  const { whereSql, params } = buildFilterWhere(filters, { availabilityExpression: "l.current_availability" });
  const sort = listingSort(query.sort);
  const needsSnapshot = hasSnapshotFilters(filters) || !["firstSeenDesc", "lastSeenDesc", "priceReductionDesc"].includes(query.sort);
  const probeListing = !rankDrops || Boolean(query.make && query.model);
  // A page needs at most pageSize history probes. Ranking or filtering reductions
  // needs the entire set, so compute the latest drop and recent membership together.
  const drops = `
    select distinct on (listing_id) listing_id, previous - asking_price_eur as amount
      ${recent ? `, bool_or(observed_at between anchor.at - interval '7 days' and anchor.at)
        over (partition by listing_id) as recent` : ""}
    from (
      select listing_id, asking_price_eur, observed_at, created_at, id,
        lead(asking_price_eur) over (partition by listing_id order by observed_at desc, created_at desc, id desc) as previous
      from listing_snapshots
      where availability = 'active' and asking_price_eur > 0
        ${probeListing ? "and listing_id = l.id" : ""}
    ) prices
    ${recent ? "cross join (select max(last_seen_at) as at from listings where current_availability = 'active') anchor" : ""}
    where previous > asking_price_eur
    order by listing_id, observed_at desc, created_at desc, id desc`;
  const order = (prefix: string) => `${prefix}sort_value ${sort.direction} nulls last, ${query.sort === "sourceUpdatedDesc" ? `${prefix}last_seen_at desc nulls last, ` : ""}${prefix}id`;
  const [result] = await sql.unsafe<{
    items: ListingTableItem[] | null; totalItems: number; includesCurrent: boolean; includesSold: boolean;
  }[]>(
    `
      with matches as ${needsSnapshot || rankDrops ? "" : "not"} materialized (
        select l.id, l.current_availability, ${sort.value} as sort_value
          ${query.sort === "sourceUpdatedDesc" ? ", l.last_seen_at" : ""}
          ${rankDrops ? ", reductions.amount" : ""}
        from listings l
        ${needsSnapshot ? "join listing_snapshots s on s.id = l.latest_snapshot_id" : ""}
        ${rankDrops ? `${recent ? "join" : "left join"} ${probeListing ? "lateral" : ""} (${drops}) reductions
          on reductions.listing_id = l.id ${recent ? "and reductions.recent" : ""}` : ""}
        ${appendWhereCondition(whereSql, "l.latest_snapshot_id is not null")}
      ), selected as materialized (
        select * from matches order by ${order("")}
        limit $${params.length + 1} offset $${params.length + 2}
      ), page as (
        select
          l.id as "listingId",
          l.source_listing_id as "sourceListingId",
          s.make_source_label as "make",
          s.model_source_label as "model",
          s.year_model as "yearModel",
          l.current_availability as availability,
          s.asking_price_eur as "askingPriceEur",
          s.observed_sold_price_eur as "observedSoldPriceEur",
          s.mileage_km as "mileageKm",
          s.seller_source_label as "seller",
          s.seller_type_source_label as "sellerType",
          s.source_updated_date::text as "sourceUpdatedDate",
          ${categorySql("s.fuel_type_source_label", "fuel")} as "fuelType",
          ${categorySql("s.transmission_source_label", "transmission")} as transmission,
          s.body_type_source_label as "bodyType",
          l.first_seen_at::text as "firstSeenAt",
          case when hero.object_key is not null then '/media/heroes/' || hero.object_key end as "thumbnailUrl",
          detail.normalized_data->>'sourceLocationLabel' as location,
          ${rankDrops ? "selected" : "reductions"}.amount as "priceReductionEur",
          l.last_seen_at::text as "lastSeenAt"
        from selected
        join listings l on l.id = selected.id
        join listing_snapshots s on s.id = l.latest_snapshot_id
        left join listing_hero_images hero on hero.listing_id = l.id
        left join listing_details detail on detail.listing_id = l.id
        ${rankDrops ? "" : `left join lateral (${drops}) reductions on true`}
        order by ${order("selected.")}
      )
      select (select json_agg(page) from page) as items, count(*)::int as "totalItems",
        coalesce(bool_or(current_availability = 'active'), false) as "includesCurrent",
        coalesce(bool_or(current_availability = 'sold'), false) as "includesSold"
      from matches
    `,
    [...params, query.pageSize, (query.page - 1) * query.pageSize],
  );
  const { items, totalItems, includesCurrent, includesSold } = result!;

  return {
    items: items ?? [],
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages: Math.min(MAX_LISTING_PAGE, Math.max(1, Math.ceil(totalItems / query.pageSize))),
    },
    sort: query.sort,
    coverage:
      options.coverage ??
      (await getSearchCoverage(sql, query, {
        sampleSize: totalItems,
        includesCurrent,
        includesSold,
      })),
  };
}

export async function getPublicListingDetail(
  sql: Sql,
  listingId: string,
): Promise<PublicListingDetailResponse | null> {
  const [detailRow] = await sql.unsafe<
    Array<
      ListingTableItem & NormalizedReference & {
        firstSeenAt: string;
        sourceUrl: string | null;
        fuelTypeSourceLabel: string | null;
        transmissionSourceLabel: string | null;
        bodyTypeSourceLabel: string | null;
        colorSourceLabel: string | null;
        normalizedData: unknown;
      }
    >
  >(
    `
      select
        l.id as "listingId",
        l.source_listing_id as "sourceListingId",
        s.make_source_label as "make",
        s.model_source_label as "model",
        s.year_model as "yearModel",
        l.current_availability as availability,
        s.asking_price_eur as "askingPriceEur",
        s.observed_sold_price_eur as "observedSoldPriceEur",
        s.mileage_km as "mileageKm",
        s.seller_source_label as "seller",
        s.seller_type_source_label as "sellerType",
        s.source_updated_date::text as "sourceUpdatedDate",
        s.fuel_type_source_label as "fuelTypeSourceLabel",
        s.transmission_source_label as "transmissionSourceLabel",
        s.body_type_source_label as "bodyTypeSourceLabel",
        s.color_source_label as "colorSourceLabel",
        coalesce(detail.normalized_data, s.normalized_data) as "normalizedData",
        case when detail.listing_id is not null then detail.normalized_payload_index else s.normalized_payload_index end as "normalizedIndex",
        encode(payload.digest,'hex') as "normalizedDigest", payload.content as "normalizedContent",
        payload.decoded_bytes as "normalizedDecodedBytes", payload.block_slot, payload.block_digest, payload.block_bytes,
        l.first_seen_at::text as "firstSeenAt",
        l.last_seen_at::text as "lastSeenAt",
        l.canonical_source_url as "sourceUrl"
      from listings l
      join listing_snapshots s on s.id = l.latest_snapshot_id
      left join listing_details detail on detail.listing_id = l.id
      left join readable_normalized_payloads payload on payload.id =
        case when detail.listing_id is not null then detail.normalized_payload_id else s.normalized_payload_id end
      where l.id = $1
    `,
    [listingId],
  );

  if (!detailRow) {
    return null;
  }

  const {
    firstSeenAt,
    sourceUrl,
    fuelTypeSourceLabel,
    transmissionSourceLabel,
    bodyTypeSourceLabel,
    colorSourceLabel,
    normalizedData: inlineData,
    normalizedIndex, normalizedDigest, normalizedContent, normalizedDecodedBytes, block_slot, block_digest, block_bytes,
    ...listing
  } = detailRow;
  const normalizedData = decodeNormalizedData({ normalizedData: inlineData, normalizedIndex,
    normalizedDigest, normalizedContent, normalizedDecodedBytes, block_slot, block_digest, block_bytes });
  const vehicleDetails = buildPublicVehicleDetails({
    sourceUpdatedDate: listing.sourceUpdatedDate,
    fuelTypeSourceLabel,
    transmissionSourceLabel,
    bodyTypeSourceLabel,
    colorSourceLabel,
    normalizedData,
  });
  const observedDataLabel =
    isRecord(normalizedData) && stringValue(normalizedData.detailParserVersion)
      ? "Search Result and Detail Page Data"
      : "Search Result Data";

  const [history, images, marketPriceContext] = await Promise.all([
    sql<
      {
        observedAt: string;
        sourceUpdatedDate: string | null;
        availability: string;
        askingPriceEur: number | null;
        observedSoldPriceEur: number | null;
        mileageKm: number | null;
      }[]
    >`
      select *
      from (
        select
          observed_at::text as "observedAt",
          source_updated_date::text as "sourceUpdatedDate",
          availability,
          asking_price_eur as "askingPriceEur",
          observed_sold_price_eur as "observedSoldPriceEur",
          mileage_km as "mileageKm"
        from listing_snapshots
        where listing_id = ${listingId}
        order by observed_at desc, created_at desc
        limit 500
      ) recent_history
      order by "observedAt" asc
    `,
    getPublicListingImages(sql, listingId),
    getListingMarketPriceContext(sql, listingId),
  ]);

  const observationContext = getListingObservationContext(history, firstSeenAt, listing.lastSeenAt);
  const normalizedFuel = normalizeVehicleCategory(fuelTypeSourceLabel, "fuel");
  const normalizedTransmission = normalizeVehicleCategory(transmissionSourceLabel, "transmission");

  return {
    listing: {
      ...listing,
      firstSeenAt,
      sourceAttribution: {
        source: "Nettiauto",
        sourceUrl,
        sourceListingId: listing.sourceListingId,
        observedDataLabel,
      },
    },
    history,
    imageMetadata: images,
    marketContext: {
      cohortDescription: "Same make and model, within one model year and 25,000 km or 20% mileage (whichever is wider), matching known fuel type, transmission and body style; same availability",
      limitations: [
        ...(!normalizedTransmission ? ["Transmission is unknown, so this comparison includes different transmissions."] : []),
        ...(!normalizedFuel ? ["Fuel type is unknown, so this comparison includes different powertrains."] : []),
        ...(!bodyTypeSourceLabel ? ["Body style is unknown, so this comparison includes different body styles."] : []),
        ...(listing.mileageKm === null || listing.mileageKm < 0 || listing.mileageKm > 2000000 || listing.yearModel === null ? ["A valid model year and mileage are required to find comparable cars."] : []),
        "Equipment, engine variant and condition can explain price differences.",
      ],
      comparisonHref: `/analyze?${new URLSearchParams({
        ...(listing.make ? { make: listing.make } : {}), ...(listing.model ? { model: listing.model } : {}),
        ...(listing.yearModel ? { modelYearFrom: String(listing.yearModel - 1), modelYearTo: String(listing.yearModel + 1) } : {}),
        ...(listing.mileageKm !== null && listing.mileageKm >= 0 && listing.mileageKm <= 2000000 ? { mileageMin: String(Math.max(0, Math.floor(listing.mileageKm - Math.max(25000, listing.mileageKm * 0.2)))), mileageMax: String(Math.min(2000000, Math.ceil(listing.mileageKm + Math.max(25000, listing.mileageKm * 0.2)))) } : {}),
        ...(normalizedFuel ? { fuelType: normalizedFuel } : {}),
        ...(normalizedTransmission ? { transmission: normalizedTransmission } : {}),
        ...(bodyTypeSourceLabel ? { bodyType: bodyTypeSourceLabel } : {}),
        availability: listing.availability === "active" ? "current" : "sold",
      }).toString()}`,
      ...marketPriceContext,
      ...observationContext,
    },
    vehicleDetails,
  };
}

async function getPublicListingImages(sql: Sql, listingId: string) {
  const [compactRows, [hero], legacyRows] = await Promise.all([
    readPublicGallery(sql, listingId),
    sql<StoredListingHeroImage[]>`
      select object_key as "objectKey", width, height
      from listing_hero_images
      where listing_id = ${listingId}
    `,
    readLegacyPublicImages(sql, listingId),
  ]);
  const compactImages = selectCompactPublicListingImages(compactRows, hero);
  const legacyImages = preferArchivedHero(selectPublicListingImages(legacyRows), hero);
  return compactImages.length >= legacyImages.length ? compactImages : legacyImages;
}

async function getListingMarketPriceContext(sql: Sql, listingId: string) {
  const [row] = await sql.unsafe<
    Array<{
      priceBasis: "asking" | "observed_sold" | null;
      sampleSize: number;
      priceP25Eur: number | string | null;
      medianPriceEur: number | string | null;
      priceP75Eur: number | string | null;
      pricePercentile: number | string | null;
      comparableListings: ListingTableItem[];
    }>
  >(
    `
      with latest_snapshots as not materialized (${latestSnapshotSql()}),
      target as (
        select
          snapshot.make_source_label,
          snapshot.model_source_label,
          snapshot.year_model,
          snapshot.mileage_km,
          snapshot.body_type_source_label,
          snapshot.current_availability,
          snapshot.fuel_type_source_label,
          snapshot.transmission_source_label,
          snapshot.asking_price_eur,
          snapshot.observed_sold_price_eur,
          case
            when snapshot.asking_price_eur is not null then 'asking'
            when snapshot.observed_sold_price_eur is not null then 'observed_sold'
            else null
          end as price_basis,
          coalesce(snapshot.asking_price_eur, snapshot.observed_sold_price_eur) as target_price
        from latest_snapshots snapshot
        where snapshot.listing_id = $1
      ),
      comparable_prices as (
        select
          case
            when target.price_basis = 'asking' then candidate.asking_price_eur
            when target.price_basis = 'observed_sold' then candidate.observed_sold_price_eur
            else null
          end as price,
          target.target_price,
          target.price_basis,
          candidate.id as snapshot_id, candidate.listing_id,
          abs(candidate.mileage_km - target.mileage_km) as mileage_distance
        from target
        join latest_snapshots candidate
          on candidate.make_source_label = target.make_source_label
          and candidate.listing_id <> $1
          and candidate.current_availability = target.current_availability
          and candidate.model_source_label = target.model_source_label
          and candidate.year_model between target.year_model - 1 and target.year_model + 1
          and target.mileage_km between 0 and 2000000
          and candidate.mileage_km between greatest(0, target.mileage_km - greatest(25000, target.mileage_km * 0.2))
            and least(2000000, target.mileage_km + greatest(25000, target.mileage_km * 0.2))
          and (${categorySql("target.fuel_type_source_label", "fuel")} is null or ${categorySql("candidate.fuel_type_source_label", "fuel")} = ${categorySql("target.fuel_type_source_label", "fuel")})
          and (${categorySql("target.transmission_source_label", "transmission")} is null or ${categorySql("candidate.transmission_source_label", "transmission")} = ${categorySql("target.transmission_source_label", "transmission")})
          and (target.body_type_source_label is null or candidate.body_type_source_label = target.body_type_source_label)
        where target.make_source_label is not null
          and target.model_source_label is not null
      )
      select
        min(price_basis) as "priceBasis",
        count(price)::int as "sampleSize",
        (percentile_cont(0.25) within group (order by price)
          filter (where price is not null))::int as "priceP25Eur",
        (percentile_cont(0.5) within group (order by price)
          filter (where price is not null))::int as "medianPriceEur",
        (percentile_cont(0.75) within group (order by price)
          filter (where price is not null))::int as "priceP75Eur",
        case when max(target_price) > 0 and count(price) filter(where price > 0) >= 5 then round(
          100.0 * count(price) filter (where price <= target_price)
          / nullif(count(price), 0)
        )::int end as "pricePercentile",
        coalesce((
          select jsonb_agg(
          jsonb_build_object('thumbnailUrl', '/media/heroes/' || hero.object_key, 'listingId', candidate.listing_id, 'sourceListingId', l.source_listing_id,
            'make', candidate.make_source_label, 'model', candidate.model_source_label, 'yearModel', candidate.year_model,
            'availability', l.current_availability, 'askingPriceEur', candidate.asking_price_eur,
            'observedSoldPriceEur', candidate.observed_sold_price_eur, 'mileageKm', candidate.mileage_km,
            'seller', candidate.seller_source_label, 'sellerType', candidate.seller_type_source_label,
            'sourceUpdatedDate', candidate.source_updated_date::text, 'lastSeenAt', l.last_seen_at::text,
            'fuelType', ${categorySql("candidate.fuel_type_source_label", "fuel")},
            'transmission', ${categorySql("candidate.transmission_source_label", "transmission")},
            'bodyType', candidate.body_type_source_label) order by examples.mileage_distance, examples.listing_id::text)
          from (
            select snapshot_id, listing_id, mileage_distance from comparable_prices where price > 0
            order by mileage_distance, listing_id::text limit 6
          ) examples
          join listing_snapshots candidate on candidate.id = examples.snapshot_id
          join listings l on l.id = examples.listing_id
          left join listing_hero_images hero on hero.listing_id = examples.listing_id
        ), '[]') as "comparableListings"
      from comparable_prices
      where price > 0
    `,
    [listingId],
  );

  return {
    priceBasis: row?.priceBasis ?? null,
    sampleSize: row?.sampleSize ?? 0,
    priceP25Eur: nullableNumber(row?.priceP25Eur ?? null),
    medianPriceEur: nullableNumber(row?.medianPriceEur ?? null),
    priceP75Eur: nullableNumber(row?.priceP75Eur ?? null),
    pricePercentile: nullableNumber(row?.pricePercentile ?? null),
    comparableListings: row?.comparableListings ?? [],
  };
}

export function getListingObservationContext(
  history: PublicListingDetailResponse["history"],
  firstSeenAt: string,
  lastSeenAt: string,
) {
  const observedDays = Math.max(
    1,
    Math.ceil((Date.parse(lastSeenAt) - Date.parse(firstSeenAt)) / (24 * 60 * 60 * 1_000)),
  );
  const prices = [...history]
    .sort((left, right) => left.observedAt.localeCompare(right.observedAt))
    .map((row) => row.askingPriceEur ?? row.observedSoldPriceEur)
    .filter((price): price is number => price !== null && price > 0);
  let recordedPriceChangeCount = 0;
  for (let index = 1; index < prices.length; index += 1) {
    if (prices[index] !== prices[index - 1]) {
      recordedPriceChangeCount += 1;
    }
  }
  return { observedDays, recordedPriceChangeCount };
}

function buildPublicVehicleDetails(input: {
  sourceUpdatedDate: string | null;
  fuelTypeSourceLabel: string | null;
  transmissionSourceLabel: string | null;
  bodyTypeSourceLabel: string | null;
  colorSourceLabel: string | null;
  normalizedData: unknown;
}): PublicVehicleDetails | null {
  const data = isRecord(input.normalizedData) ? input.normalizedData : {};
  const details: PublicVehicleDetails = {
    sourceUpdatedDate: stringValue(data.sourceUpdatedDate) ?? input.sourceUpdatedDate,
    sourceLocationLabel: stringValue(data.sourceLocationLabel),
    registrationNumber: stringValue(data.registrationNumber),
    officeFeeEur: numberValue(data.officeFeeEur),
    engineSourceLabel: stringValue(data.engineSourceLabel),
    fuelTypeSourceLabel: stringValue(data.fuelTypeSourceLabel) ?? input.fuelTypeSourceLabel,
    transmissionSourceLabel: stringValue(data.transmissionSourceLabel) ?? input.transmissionSourceLabel,
    drivetrainSourceLabel: stringValue(data.drivetrainSourceLabel),
    firstRegistrationDate: stringValue(data.firstRegistrationDate),
    inspectionDateLabel: stringValue(data.inspectionDateLabel),
    bodyTypeSourceLabel: stringValue(data.bodyTypeSourceLabel) ?? input.bodyTypeSourceLabel,
    vehicleTypeSourceLabel: stringValue(data.vehicleTypeSourceLabel),
    colorSourceLabel: stringValue(data.colorSourceLabel) ?? input.colorSourceLabel,
    powerKw: numberValue(data.powerKw),
    powerHp: numberValue(data.powerHp),
    topSpeedKmh: numberValue(data.topSpeedKmh),
    acceleration0To100S: numberValue(data.acceleration0To100S),
    seatCount: numberValue(data.seatCount),
    doorCount: numberValue(data.doorCount),
    steeringSideSourceLabel: stringValue(data.steeringSideSourceLabel),
    curbWeightKg: numberValue(data.curbWeightKg),
    grossWeightKg: numberValue(data.grossWeightKg),
    towingWeightBrakedKg: numberValue(data.towingWeightBrakedKg),
    towingWeightUnbrakedKg: numberValue(data.towingWeightUnbrakedKg),
    co2GKm: numberValue(data.co2GKm),
    energyEfficiencyClassSourceLabel: stringValue(data.energyEfficiencyClassSourceLabel),
    fuelConsumptionSourceLabel: stringValue(data.fuelConsumptionSourceLabel),
    fuelConsumptionCityL100Km: numberValue(data.fuelConsumptionCityL100Km),
    fuelConsumptionHighwayL100Km: numberValue(data.fuelConsumptionHighwayL100Km),
    fuelConsumptionCombinedL100Km: numberValue(data.fuelConsumptionCombinedL100Km),
    sellerNotes: stringValue(data.sellerNotes),
    equipmentGroups: equipmentGroupValues(data.equipmentGroups),
  };

  return Object.values(details).some((value) =>
    Array.isArray(value) ? value.length > 0 : value !== null,
  )
    ? details
    : null;
}

export async function getAdminCrawlerStatus(
  sql: Sql,
  state: {
    enabled: boolean;
    paused: boolean;
    delayMs: number;
    maxPagesPerRun: number;
    detailEnabled: boolean;
    detailMaxPerRun: number;
  },
): Promise<AdminCrawlerStatusResponse> {
  const [lastSuccessfulCrawls, recentRuns, freshnessBySegment, queueBacklog] = await Promise.all([
    sql<AdminCrawlerStatusResponse["lastSuccessfulCrawls"]>`
      select distinct on (crawl_kind)
        crawl_kind as "crawlKind",
        finished_at::text as "finishedAt",
        parsed_listing_count as "parsedListingCount"
      from crawl_runs
      where status = 'completed'
      order by crawl_kind, finished_at desc nulls last
    `,
    sql<AdminCrawlerStatusResponse["recentRuns"]>`
      select
        id,
        crawl_kind as "crawlKind",
        status,
        started_at::text as "startedAt",
        finished_at::text as "finishedAt",
        fetched_page_count as "fetchedPageCount",
        parsed_listing_count as "parsedListingCount",
        failure_reason as "failureReason"
      from crawl_runs
      order by created_at desc
      limit 10
    `,
    sql<AdminCrawlerStatusResponse["freshnessBySegment"]>`
      select
        crawl_kind as "crawlKind",
        last_success_at::text as "lastSuccessAt",
        last_failure_at::text as "lastFailureAt",
        enabled,
        paused_until::text as "pausedUntil",
        pause_reason as "pauseReason"
      from source_search_queries
      order by priority asc, crawl_kind asc
    `,
    getQueueBacklog(sql),
  ]);

  return {
    crawlerState: state,
    lastSuccessfulCrawls,
    recentRuns,
    freshnessBySegment,
    queueBacklog,
  };
}

export async function getAdminCrawlerDiagnostics(
  sql: Sql,
): Promise<AdminCrawlerDiagnosticsResponse> {
  const [failureCounts, sourceFetchFailures, parserErrors, failedJobs, qualityRows, parserVersionRows] = await Promise.all([
    sql<AdminCrawlerDiagnosticsResponse["failureCounts"]>`
      select coalesce(failure_reason, 'unknown') as "failureReason", count(*)::int as count
      from crawl_runs
      where status in ('failed', 'partial')
        and created_at >= now() - interval '30 days'
      group by 1
      order by count desc
      limit 10
    `,
    sql<AdminCrawlerDiagnosticsResponse["latestSourceFetchFailures"]>`
      select
        fetched_at::text as "fetchedAt",
        fetch_kind as "fetchKind",
        page_number as "pageNumber",
        source_url as "sourceUrl",
        response_status as "responseStatus",
        response_body_shape as "responseBodyShape",
        response_diagnostics as "responseDiagnostics",
        error_type as "errorType",
        left(error_message, 500) as "errorMessage"
      from source_fetches
      where error_type is not null
      order by fetched_at desc
      limit 10
    `,
    sql<AdminCrawlerDiagnosticsResponse["latestParserErrorSummaries"]>`
      select
        captured_at::text as "capturedAt",
        parser_version as "parserVersion",
        left(coalesce(parse_error, 'unknown parser error'), 240) as "parseError"
      from raw_listing_records
      where parser_status = 'failed'
      order by captured_at desc
      limit 10
    `,
    getLatestFailedJobs(sql),
    sql<{
      totalListings: number;
      detailEnrichedListings: number;
      makeCount: number;
      modelCount: number;
      yearCount: number;
      priceCount: number;
      mileageCount: number;
      fuelCount: number;
      transmissionCount: number;
    }[]>`
      with latest_snapshots as (${sql.unsafe(latestSnapshotSql())})
      select
        count(*)::int as "totalListings",
        (
          select count(*)::int
          from listings detail_listing
          join listing_snapshots detail_snapshot
            on detail_snapshot.id = detail_listing.latest_snapshot_id
          left join listing_details detail on detail.listing_id = detail_listing.id
          where detail.listing_id is not null
             or detail_snapshot.normalized_data ? 'detailParserVersion'
        ) as "detailEnrichedListings",
        count(make_source_label)::int as "makeCount",
        count(model_source_label)::int as "modelCount",
        count(year_model)::int as "yearCount",
        count(coalesce(asking_price_eur, observed_sold_price_eur))::int as "priceCount",
        count(mileage_km)::int as "mileageCount",
        count(fuel_type_source_label)::int as "fuelCount",
        count(transmission_source_label)::int as "transmissionCount"
      from latest_snapshots
    `,
    sql<Array<AdminCrawlerDiagnosticsResponse["dataQuality"]["parserVersions"][number] & {
      rawRecordsLast30Days: number;
      failedRawRecordsLast30Days: number;
    }>>`
      with parser_versions as (
        select
          parser_version as "parserVersion",
          count(*)::int as "recordCount",
          count(*) filter (where parser_status = 'failed')::int as "failedCount",
          max(captured_at)::text as "latestCapturedAt"
        from raw_listing_records
        where captured_at >= now() - interval '30 days'
        group by parser_version
      )
      select
        "parserVersion",
        "recordCount",
        "failedCount",
        "latestCapturedAt",
        sum("recordCount") over ()::int as "rawRecordsLast30Days",
        sum("failedCount") over ()::int as "failedRawRecordsLast30Days"
      from parser_versions
      order by "latestCapturedAt" desc
      limit 10
    `,
  ]);

  const quality = qualityRows[0] ?? {
    totalListings: 0,
    detailEnrichedListings: 0,
    makeCount: 0,
    modelCount: 0,
    yearCount: 0,
    priceCount: 0,
    mileageCount: 0,
    fuelCount: 0,
    transmissionCount: 0,
  };
  const rawQuality = parserVersionRows[0] ?? {
    rawRecordsLast30Days: 0,
    failedRawRecordsLast30Days: 0,
  };
  const parserVersions = parserVersionRows.map((row) => ({
    parserVersion: row.parserVersion,
    recordCount: row.recordCount,
    failedCount: row.failedCount,
    latestCapturedAt: row.latestCapturedAt,
  }));
  const fieldCoverage = [
    ["Make", quality.makeCount],
    ["Model", quality.modelCount],
    ["Model year", quality.yearCount],
    ["Price", quality.priceCount],
    ["Mileage", quality.mileageCount],
    ["Fuel type", quality.fuelCount],
    ["Transmission", quality.transmissionCount],
  ].map(([field, presentCount]) => ({
    field: String(field),
    presentCount: Number(presentCount),
    percentage: quality.totalListings === 0
      ? 0
      : Math.round((Number(presentCount) / quality.totalListings) * 1_000) / 10,
  }));

  return {
    failureCounts,
    latestSourceFetchFailures: sourceFetchFailures,
    latestParserErrorSummaries: parserErrors,
    latestFailedJobs: failedJobs,
    dataQuality: {
      totalListings: quality.totalListings,
      detailEnrichedListings: quality.detailEnrichedListings,
      rawRecordsLast30Days: rawQuality.rawRecordsLast30Days,
      failedRawRecordsLast30Days: rawQuality.failedRawRecordsLast30Days,
      fieldCoverage,
      parserVersions,
    },
  };
}

// One scan for the whole picker. Keep only the grouped choices, never the listing rows.
export async function loadFilterCatalog(sql: Sql) {
  const rows = await sql.unsafe<{
    make: string | null;
    model: string | null;
    minYear: number | null;
    maxYear: number | null;
    sellers: string[];
    bodies: string[];
    fuels: string[];
    transmissions: string[];
  }[]>(`
    with choices as (
      select make_source_label, model_source_label, seller_type_source_label,
        body_type_source_label, fuel_type_source_label, transmission_source_label,
        min(year_model) as first_year, max(year_model) as last_year
      from (${latestSnapshotSql()}) latest
      group by make_source_label, model_source_label, seller_type_source_label,
        body_type_source_label, fuel_type_source_label, transmission_source_label
    )
    select make_source_label as make, model_source_label as model,
      min(first_year) as "minYear", max(last_year) as "maxYear",
      array_remove(array_agg(distinct seller_type_source_label), null) as sellers,
      array_remove(array_agg(distinct body_type_source_label), null) as bodies,
      array_remove(array_agg(distinct fuel_type_source_label), null) as fuels,
      array_remove(array_agg(distinct transmission_source_label), null) as transmissions
    from choices group by make_source_label, model_source_label order by 1, 2
  `);
  const unique = (values: string[]) => [...new Set(values)].sort();
  for (const row of rows) {
    row.fuels = row.fuels.map(label => normalizeVehicleCategory(label, "fuel")).filter(value => value !== null);
    row.transmissions = row.transmissions.map(label => normalizeVehicleCategory(label, "transmission")).filter(value => value !== null);
  }
  const makes = [...new Set(rows.flatMap(row => row.make === null ? [] : [row.make]))];
  const sellerTypes = unique(rows.flatMap(row => row.sellers));
  const bodyTypes = unique(rows.flatMap(row => row.bodies));

  return ({ make, model }: Partial<ListingFiltersQuery>): FilterMetadata => {
    const group = make ? rows.filter(row => row.make === make) : rows;
    const matches = model ? group.filter(row => row.model === model) : group;
    const yearRange = { min: null, max: null } as FilterMetadata["yearRange"];
    for (const { minYear, maxYear } of matches) {
      if (minYear !== null && (yearRange.min === null || minYear < yearRange.min)) yearRange.min = minYear;
      if (maxYear !== null && (yearRange.max === null || maxYear > yearRange.max)) yearRange.max = maxYear;
    }
    return {
      makes, sellerTypes, bodyTypes, yearRange,
      models: make ? group.flatMap(row => row.model === null ? [] : [row.model]) : [],
      fuelTypes: unique(matches.flatMap(row => row.fuels)),
      transmissions: unique(matches.flatMap(row => row.transmissions)),
      availability: ["all", "current", "sold"],
    };
  };
}

async function getSummaryAndCoverage(
  sql: Sql,
  filters: ListingFiltersQuery,
): Promise<Pick<AnalyticsTrendResponse, "summary" | "coverage">> {
  const { whereSql, params } = buildFilterWhere(filters);
  const analyticsMileageSql = validAnalyticsMileageSql("s");
  const [row] = await sql.unsafe<
    {
      listingCount: number;
      activeCount: number;
      soldCount: number;
      medianAskingPriceEur: number | null;
      medianObservedSoldPriceEur: number | null;
      medianMileageKm: number | null;
      askingPriceSampleSize: number;
      observedSoldPriceSampleSize: number;
      mileageSampleSize: number;
      sampleSize: number;
      includesCurrent: boolean | null;
      includesSold: boolean | null;
    }[]
  >(
    `
      with latest_snapshots as (${latestSnapshotSql()})
      select
        count(*)::int as "listingCount",
        count(*) filter (where s.current_availability = 'active')::int as "activeCount",
        count(*) filter (where s.current_availability = 'sold')::int as "soldCount",
        (percentile_cont(0.5) within group (order by s.asking_price_eur)
          filter (where s.asking_price_eur is not null))::int as "medianAskingPriceEur",
        (percentile_cont(0.5) within group (order by s.observed_sold_price_eur)
          filter (where s.observed_sold_price_eur is not null))::int as "medianObservedSoldPriceEur",
        (percentile_cont(0.5) within group (order by ${analyticsMileageSql})
          filter (where ${analyticsMileageSql} is not null))::int as "medianMileageKm",
        count(s.asking_price_eur)::int as "askingPriceSampleSize",
        count(s.observed_sold_price_eur)::int as "observedSoldPriceSampleSize",
        count(${analyticsMileageSql})::int as "mileageSampleSize",
        count(*)::int as "sampleSize",
        bool_or(s.current_availability = 'active') as "includesCurrent",
        bool_or(s.current_availability = 'sold') as "includesSold"
      from latest_snapshots s
      ${whereSql}
    `,
    params,
  );
  const coverageState = await getCoverageState(sql, filters.availability);

  return {
    summary: {
      listingCount: row?.listingCount ?? 0,
      activeCount: row?.activeCount ?? 0,
      soldCount: row?.soldCount ?? 0,
      medianAskingPriceEur: row?.medianAskingPriceEur ?? null,
      medianObservedSoldPriceEur: row?.medianObservedSoldPriceEur ?? null,
      medianMileageKm: row?.medianMileageKm ?? null,
      askingPriceSampleSize: row?.askingPriceSampleSize ?? 0,
      observedSoldPriceSampleSize: row?.observedSoldPriceSampleSize ?? 0,
      mileageSampleSize: row?.mileageSampleSize ?? 0,
    },
    coverage: {
      lastRelevantCrawlAt: coverageState.lastRelevantCrawlAt,
      sampleSize: row?.sampleSize ?? 0,
      includesCurrent: row?.includesCurrent ?? false,
      includesSold: row?.includesSold ?? false,
      dataSource: filters.transmission || filters.bodyType ? "search_and_detail_data" : "search_result_data",
      completeness: coverageState.completeness,
    },
  };
}

async function getMarketOverTime(sql: Sql, filters: ListingFiltersQuery): Promise<MarketOverTimePoint[]> {
  const interval = filters.interval;
  const bucketStep = intervalToSqlInterval(interval);
  const runTimeFilter = buildCompletedRunTimeWhere(filters);
  const { whereSql, params: snapshotParams } = buildFilterWhere(
    {
      ...filters,
      from: undefined,
      to: undefined,
    },
    {
      startIndex: runTimeFilter.params.length,
      availabilityExpression: "s.availability",
    },
  );
  const params = [...runTimeFilter.params, ...snapshotParams];
  // Bound the probe: selective filters benefit from indexed lookups, broad ones need a bulk join.
  let restrictListings = Boolean(filters.make && filters.model);
  if (!restrictListings && hasSnapshotFilters(filters)) {
    const candidateFilter = buildFilterWhere(filters, { availabilityExpression: "s.availability" });
    const [candidate] = await sql.unsafe<{ candidateCount: number }[]>(`
      select count(*)::int as "candidateCount" from (
        select distinct s.listing_id from listing_snapshots s ${candidateFilter.whereSql}
        limit 10001
      ) candidates
    `, candidateFilter.params);
    restrictListings = candidate!.candidateCount <= 10000;
  }
  // PostgreSQL underestimates bucketed sightings about 700-fold, so the broad
  // query must not depend on that estimate. Sightings are deduplicated by the
  // same sort the snapshot join needs, listings join the well-estimated snapshot
  // side instead of being looked up per sighting, and buckets are aggregated
  // before empty periods are attached so the rows are sorted only once.
  const rows = await sql.unsafe<
    {
      bucket: string;
      listingCount: number;
      activeCount: number | null;
      soldCount: number | null;
      newListingCount: number;
      includesCurrentRun: boolean;
      includesSoldRun: boolean;
      averageAskingPriceEur: number | null;
      averageObservedSoldPriceEur: number | null;
      medianAskingPriceEur: number | string | null;
      medianObservedSoldPriceEur: number | string | null;
      sampleSize: number;
      askingPriceSampleSize: number;
      observedSoldPriceSampleSize: number;
    }[]
  >(
    `
      with ${restrictListings ? `matching_listings as materialized (
        select distinct s.listing_id from listing_snapshots s ${whereSql}
      ),` : ""} selected_runs as (
        select distinct on (date_trunc('${interval}', cr.finished_at), cr.search_query_id)
          cr.id,
          cr.search_query_id,
          cr.crawl_kind,
          date_trunc('${interval}', cr.finished_at) as bucket_start
        from crawl_runs cr
        ${runTimeFilter.whereSql}
        order by date_trunc('${interval}', cr.finished_at), cr.search_query_id, cr.finished_at desc
      ),
      observed_run_buckets as (
        select
          bucket_start,
          bool_or(crawl_kind = 'current') as includes_current_run,
          bool_or(crawl_kind = 'sold') as includes_sold_run
        from selected_runs
        group by bucket_start
      ),
      run_buckets as (
        select series.bucket_start,
          coalesce(observed.includes_current_run, false) as includes_current_run,
          coalesce(observed.includes_sold_run, false) as includes_sold_run
        from generate_series(
          (select min(bucket_start) from observed_run_buckets),
          (select max(bucket_start) from observed_run_buckets), interval '${bucketStep}'
        ) series(bucket_start)
        left join observed_run_buckets observed using (bucket_start)
      ),
      sighting_buckets as not materialized (
        select distinct on (sighting.listing_id, run.bucket_start, run.crawl_kind)
          run.bucket_start,
          run.crawl_kind,
          sighting.listing_id,
          sighting.seen_at
        ${selectedSightingsSql(restrictListings ? "indexed" : "all")}
        order by sighting.listing_id, run.bucket_start, run.crawl_kind, sighting.seen_at desc
      ),
      snapshot_periods as not materialized (
        select
          snapshot.listing_id,
          snapshot.observed_at,
          lag(snapshot.observed_at) over (
            partition by snapshot.listing_id
            order by snapshot.observed_at desc, snapshot.created_at desc, snapshot.id desc
          ) as next_observed_at,
          snapshot.availability,
          snapshot.asking_price_eur,
          snapshot.observed_sold_price_eur,
          snapshot.mileage_km,
          snapshot.year_model,
          snapshot.make_source_label,
          snapshot.model_source_label,
          snapshot.seller_type_source_label,
          snapshot.fuel_type_source_label,
          snapshot.transmission_source_label,
          snapshot.body_type_source_label,
          snapshot.engine_size_l,
          listing.first_seen_at
        from listing_snapshots snapshot
        join listings listing on listing.id = snapshot.listing_id
      ),
      bucketed_snapshots as (
        select
          b.bucket_start,
          b.crawl_kind,
          b.seen_at,
          b.listing_id,
          ${restrictListings ? "l" : "s"}.first_seen_at,
          s.availability,
          s.asking_price_eur,
          s.observed_sold_price_eur
        from sighting_buckets b
        ${restrictListings ? `join listings l on l.id = b.listing_id
        join lateral (
          select snapshot.*
          from listing_snapshots snapshot
          where snapshot.listing_id = b.listing_id
            and snapshot.observed_at <= b.seen_at
          order by snapshot.observed_at desc, snapshot.created_at desc, snapshot.id desc
          limit 1
        ) s on true` : `join snapshot_periods s
          on s.listing_id = b.listing_id
          and s.observed_at <= b.seen_at
          and (
            s.next_observed_at is null
            or s.next_observed_at > b.seen_at
          )`}
        ${whereSql}
      ),
      bucket_stats as (
        select
          snapshot.bucket_start,
          count(distinct snapshot.listing_id)::int as listing_count,
          count(*) filter (
            where snapshot.crawl_kind = 'current' and snapshot.availability = 'active'
          )::int as active_count,
          count(*) filter (
            where snapshot.crawl_kind = 'sold' and snapshot.availability = 'sold'
          )::int as sold_count,
          count(distinct snapshot.listing_id) filter (
            where snapshot.first_seen_at >= snapshot.bucket_start
              and snapshot.first_seen_at < snapshot.bucket_start + interval '${bucketStep}'
          )::int as new_listing_count,
          (avg(snapshot.asking_price_eur) filter (where snapshot.asking_price_eur > 0))::float8 as average_asking_price,
          (avg(snapshot.observed_sold_price_eur) filter (where snapshot.observed_sold_price_eur > 0))::float8 as average_sold_price,
          (percentile_cont(0.5) within group (order by snapshot.asking_price_eur)
            filter (where snapshot.asking_price_eur > 0))::int as median_asking_price,
          (percentile_cont(0.5) within group (order by snapshot.observed_sold_price_eur)
            filter (where snapshot.observed_sold_price_eur > 0))::int as median_sold_price,
          count(*) filter (where snapshot.asking_price_eur > 0)::int as asking_price_count,
          count(*) filter (where snapshot.observed_sold_price_eur > 0)::int as sold_price_count
        from bucketed_snapshots snapshot
        group by snapshot.bucket_start
      )
      select
        run_bucket.bucket_start::date::text as "bucket",
        coalesce(stats.listing_count, 0) as "listingCount",
        case when run_bucket.includes_current_run then coalesce(stats.active_count, 0) end as "activeCount",
        case when run_bucket.includes_sold_run then coalesce(stats.sold_count, 0) end as "soldCount",
        coalesce(stats.new_listing_count, 0) as "newListingCount",
        run_bucket.includes_current_run as "includesCurrentRun",
        run_bucket.includes_sold_run as "includesSoldRun",
        stats.average_asking_price as "averageAskingPriceEur",
        stats.average_sold_price as "averageObservedSoldPriceEur",
        stats.median_asking_price as "medianAskingPriceEur",
        stats.median_sold_price as "medianObservedSoldPriceEur",
        coalesce(stats.listing_count, 0) as "sampleSize",
        coalesce(stats.asking_price_count, 0) as "askingPriceSampleSize",
        coalesce(stats.sold_price_count, 0) as "observedSoldPriceSampleSize"
      from run_buckets run_bucket
      left join bucket_stats stats on stats.bucket_start = run_bucket.bucket_start
      order by run_bucket.bucket_start
    `,
    params,
  );

  const points = rows.map(normalizeMarketOverTimePoint);
  if (!points.some(point => point.includesSoldRun)) return points;

  // The archive uses the last complete run per period. First detections use
  // every complete run after that search's baseline. Check earlier evidence
  // across all dates, filters and run states, even if it had no usable price.
  const firstSold = await sql.unsafe<{
    bucket: string;
    firstSeenSoldPriceSampleSize: number;
    averageFirstSeenSoldPriceEur: number | null;
    medianFirstSeenSoldPriceEur: number | null;
  }[]>(`
    with eligible_runs as materialized (
      select cr.id, date_trunc('${interval}', cr.finished_at)::date as bucket
      from crawl_runs cr
      ${runTimeFilter.whereSql} and cr.crawl_kind = 'sold'
        and exists (
          select 1 from crawl_runs previous
          where previous.search_query_id = cr.search_query_id and previous.crawl_kind = 'sold'
            and previous.status = 'completed' and previous.is_complete
            and previous.finished_at < cr.finished_at
        )
    ), first_prices as materialized (
      select s.raw_listing_record_id, s.observed_sold_price_eur as price
      from listing_snapshots s
      ${whereSql} and s.availability = 'sold' and s.observed_sold_price_eur > 0
        and exists (select 1 from eligible_runs)
        and not exists (
          select 1 from listing_snapshots earlier
          where earlier.listing_id = s.listing_id and earlier.availability = 'sold'
            and (earlier.observed_at, earlier.created_at, earlier.id) < (s.observed_at, s.created_at, s.id)
        )
    )
    select run.bucket::text as bucket, count(p.price)::int as "firstSeenSoldPriceSampleSize",
      avg(p.price)::float8 as "averageFirstSeenSoldPriceEur",
      (percentile_cont(0.5) within group (order by p.price))::int as "medianFirstSeenSoldPriceEur"
    from eligible_runs run
    left join (first_prices p join raw_listing_records r on r.id = p.raw_listing_record_id)
      on r.crawl_run_id = run.id
    group by run.bucket
  `, params);
  const byBucket = new Map(firstSold.map(row => [row.bucket, row]));
  return points.map(point => ({
    ...point,
    firstSeenSoldPriceSampleSize: null,
    averageFirstSeenSoldPriceEur: null,
    medianFirstSeenSoldPriceEur: null,
    ...byBucket.get(point.bucket),
  }));
}

export function normalizeMarketOverTimePoint(
  row: Omit<MarketOverTimePoint, "medianAskingPriceEur" | "medianObservedSoldPriceEur"> & {
    medianAskingPriceEur: number | string | null;
    medianObservedSoldPriceEur: number | string | null;
  },
): MarketOverTimePoint {
  return {
    ...row,
    activeCount: row.includesCurrentRun ? row.activeCount ?? 0 : null,
    soldCount: row.includesSoldRun ? row.soldCount ?? 0 : null,
    medianAskingPriceEur: nullableNumber(row.medianAskingPriceEur),
    medianObservedSoldPriceEur: nullableNumber(row.medianObservedSoldPriceEur),
  };
}

async function getPriceByYear(sql: Sql, filters: ListingFiltersQuery): Promise<PriceByYearPoint[]> {
  const { whereSql, params } = buildFilterWhere(filters);
  const analyticsMileageSql = validAnalyticsMileageSql("s");
  const rows = await sql.unsafe<
    {
      yearModel: number;
      listingCount: number;
      askingPriceSampleSize: number;
      observedSoldPriceSampleSize: number;
      medianMileageKm: number | string | null;
      askingPriceP25Eur: number | string | null;
      medianAskingPriceEur: number | string | null;
      askingPriceP75Eur: number | string | null;
      observedSoldPriceP25Eur: number | string | null;
      medianObservedSoldPriceEur: number | string | null;
      observedSoldPriceP75Eur: number | string | null;
    }[]
  >(
    `
      with latest_snapshots as (${latestSnapshotSql()})
      select
        s.year_model as "yearModel",
        count(*)::int as "listingCount",
        count(s.asking_price_eur)::int as "askingPriceSampleSize",
        count(s.observed_sold_price_eur)::int as "observedSoldPriceSampleSize",
        (percentile_cont(0.5) within group (order by ${analyticsMileageSql})
          filter (where ${analyticsMileageSql} is not null))::int as "medianMileageKm",
        (percentile_cont(0.25) within group (order by s.asking_price_eur)
          filter (where s.asking_price_eur is not null))::int as "askingPriceP25Eur",
        (percentile_cont(0.5) within group (order by s.asking_price_eur)
          filter (where s.asking_price_eur is not null))::int as "medianAskingPriceEur",
        (percentile_cont(0.75) within group (order by s.asking_price_eur)
          filter (where s.asking_price_eur is not null))::int as "askingPriceP75Eur",
        (percentile_cont(0.25) within group (order by s.observed_sold_price_eur)
          filter (where s.observed_sold_price_eur is not null))::int as "observedSoldPriceP25Eur",
        (percentile_cont(0.5) within group (order by s.observed_sold_price_eur)
          filter (where s.observed_sold_price_eur is not null))::int as "medianObservedSoldPriceEur",
        (percentile_cont(0.75) within group (order by s.observed_sold_price_eur)
          filter (where s.observed_sold_price_eur is not null))::int as "observedSoldPriceP75Eur"
      from latest_snapshots s
      ${appendWhereCondition(whereSql, "s.year_model is not null")}
      group by s.year_model
      order by s.year_model asc
    `,
    params,
  );

  return rows.map((row) => ({
    yearModel: row.yearModel,
    listingCount: row.listingCount,
    askingPriceSampleSize: row.askingPriceSampleSize,
    observedSoldPriceSampleSize: row.observedSoldPriceSampleSize,
    medianMileageKm: nullableNumber(row.medianMileageKm),
    askingPriceP25Eur: nullableNumber(row.askingPriceP25Eur),
    medianAskingPriceEur: nullableNumber(row.medianAskingPriceEur),
    askingPriceP75Eur: nullableNumber(row.askingPriceP75Eur),
    observedSoldPriceP25Eur: nullableNumber(row.observedSoldPriceP25Eur),
    medianObservedSoldPriceEur: nullableNumber(row.medianObservedSoldPriceEur),
    observedSoldPriceP75Eur: nullableNumber(row.observedSoldPriceP75Eur),
  }));
}

async function getPriceByMileageBucket(
  sql: Sql,
  filters: ListingFiltersQuery,
): Promise<PriceByMileageBucketPoint[]> {
  const { whereSql, params } = buildFilterWhere(filters);
  const mileageBucketSql = `(floor(s.mileage_km::numeric / ${ANALYTICS_MILEAGE_BUCKET_KM})::int * ${ANALYTICS_MILEAGE_BUCKET_KM})`;
  const rows = await sql.unsafe<
    {
      bucketStartKm: number;
      listingCount: number;
      askingPriceSampleSize: number;
      observedSoldPriceSampleSize: number;
      medianYearModel: number | string | null;
      askingPriceP25Eur: number | string | null;
      medianAskingPriceEur: number | string | null;
      askingPriceP75Eur: number | string | null;
      observedSoldPriceP25Eur: number | string | null;
      medianObservedSoldPriceEur: number | string | null;
      observedSoldPriceP75Eur: number | string | null;
    }[]
  >(
    `
      with latest_snapshots as (${latestSnapshotSql()})
      select
        ${mileageBucketSql} as "bucketStartKm",
        count(*)::int as "listingCount",
        count(s.asking_price_eur)::int as "askingPriceSampleSize",
        count(s.observed_sold_price_eur)::int as "observedSoldPriceSampleSize",
        (percentile_cont(0.5) within group (order by s.year_model)
          filter (where s.year_model is not null))::int as "medianYearModel",
        (percentile_cont(0.25) within group (order by s.asking_price_eur)
          filter (where s.asking_price_eur is not null))::int as "askingPriceP25Eur",
        (percentile_cont(0.5) within group (order by s.asking_price_eur)
          filter (where s.asking_price_eur is not null))::int as "medianAskingPriceEur",
        (percentile_cont(0.75) within group (order by s.asking_price_eur)
          filter (where s.asking_price_eur is not null))::int as "askingPriceP75Eur",
        (percentile_cont(0.25) within group (order by s.observed_sold_price_eur)
          filter (where s.observed_sold_price_eur is not null))::int as "observedSoldPriceP25Eur",
        (percentile_cont(0.5) within group (order by s.observed_sold_price_eur)
          filter (where s.observed_sold_price_eur is not null))::int as "medianObservedSoldPriceEur",
        (percentile_cont(0.75) within group (order by s.observed_sold_price_eur)
          filter (where s.observed_sold_price_eur is not null))::int as "observedSoldPriceP75Eur"
      from latest_snapshots s
      ${appendWhereCondition(
        whereSql,
        `s.mileage_km between 0 and ${ANALYTICS_MAX_MILEAGE_KM}`,
      )}
      group by 1
      order by 1
      limit 80
    `,
    params,
  );

  return rows.map((row) => ({
    bucketStartKm: row.bucketStartKm,
    bucketEndKm: row.bucketStartKm + ANALYTICS_MILEAGE_BUCKET_KM - 1,
    listingCount: row.listingCount,
    askingPriceSampleSize: row.askingPriceSampleSize,
    observedSoldPriceSampleSize: row.observedSoldPriceSampleSize,
    medianYearModel: nullableNumber(row.medianYearModel),
    askingPriceP25Eur: nullableNumber(row.askingPriceP25Eur),
    medianAskingPriceEur: nullableNumber(row.medianAskingPriceEur),
    askingPriceP75Eur: nullableNumber(row.askingPriceP75Eur),
    observedSoldPriceP25Eur: nullableNumber(row.observedSoldPriceP25Eur),
    medianObservedSoldPriceEur: nullableNumber(row.medianObservedSoldPriceEur),
    observedSoldPriceP75Eur: nullableNumber(row.observedSoldPriceP75Eur),
  }));
}

async function getPriceByTransmission(
  sql: Sql,
  filters: ListingFiltersQuery,
): Promise<PriceByTransmissionPoint[]> {
  const { whereSql, params } = buildFilterWhere(filters);
  const analyticsMileageSql = validAnalyticsMileageSql("s");
  const rows = await sql.unsafe<
    Array<
      Omit<PriceByTransmissionPoint, "medianMileageKm" | "askingPriceP25Eur" | "medianAskingPriceEur" | "askingPriceP75Eur" | "observedSoldPriceP25Eur" | "medianObservedSoldPriceEur" | "observedSoldPriceP75Eur"> & {
        medianMileageKm: number | string | null;
        askingPriceP25Eur: number | string | null;
        medianAskingPriceEur: number | string | null;
        askingPriceP75Eur: number | string | null;
        observedSoldPriceP25Eur: number | string | null;
        medianObservedSoldPriceEur: number | string | null;
        observedSoldPriceP75Eur: number | string | null;
      }
    >
  >(
    `
      with latest_snapshots as (${latestSnapshotSql()})
      select
        ${categorySql("s.transmission_source_label", "transmission")} as transmission,
        count(*)::int as "listingCount",
        count(s.asking_price_eur)::int as "askingPriceSampleSize",
        count(s.observed_sold_price_eur)::int as "observedSoldPriceSampleSize",
        (percentile_cont(0.5) within group (order by ${analyticsMileageSql})
          filter (where ${analyticsMileageSql} is not null))::int as "medianMileageKm",
        (percentile_cont(0.25) within group (order by s.asking_price_eur)
          filter (where s.asking_price_eur is not null))::int as "askingPriceP25Eur",
        (percentile_cont(0.5) within group (order by s.asking_price_eur)
          filter (where s.asking_price_eur is not null))::int as "medianAskingPriceEur",
        (percentile_cont(0.75) within group (order by s.asking_price_eur)
          filter (where s.asking_price_eur is not null))::int as "askingPriceP75Eur",
        (percentile_cont(0.25) within group (order by s.observed_sold_price_eur)
          filter (where s.observed_sold_price_eur is not null))::int as "observedSoldPriceP25Eur",
        (percentile_cont(0.5) within group (order by s.observed_sold_price_eur)
          filter (where s.observed_sold_price_eur is not null))::int as "medianObservedSoldPriceEur",
        (percentile_cont(0.75) within group (order by s.observed_sold_price_eur)
          filter (where s.observed_sold_price_eur is not null))::int as "observedSoldPriceP75Eur"
      from latest_snapshots s
      ${appendWhereCondition(whereSql, `${categorySql("s.transmission_source_label", "transmission")} is not null`)}
      group by ${categorySql("s.transmission_source_label", "transmission")}
      order by "listingCount" desc, transmission asc
      limit 12
    `,
    params,
  );

  return rows.map((row) => ({
    ...row,
    medianMileageKm: nullableNumber(row.medianMileageKm),
    askingPriceP25Eur: nullableNumber(row.askingPriceP25Eur),
    medianAskingPriceEur: nullableNumber(row.medianAskingPriceEur),
    askingPriceP75Eur: nullableNumber(row.askingPriceP75Eur),
    observedSoldPriceP25Eur: nullableNumber(row.observedSoldPriceP25Eur),
    medianObservedSoldPriceEur: nullableNumber(row.medianObservedSoldPriceEur),
    observedSoldPriceP75Eur: nullableNumber(row.observedSoldPriceP75Eur),
  }));
}

async function getPriceByFuelType(
  sql: Sql,
  filters: ListingFiltersQuery,
): Promise<PriceByFuelTypePoint[]> {
  const { whereSql, params } = buildFilterWhere(filters);
  const analyticsMileageSql = validAnalyticsMileageSql("s");
  const rows = await sql.unsafe<
    Array<
      Omit<PriceByFuelTypePoint, "medianMileageKm" | "askingPriceP25Eur" | "medianAskingPriceEur" | "askingPriceP75Eur" | "observedSoldPriceP25Eur" | "medianObservedSoldPriceEur" | "observedSoldPriceP75Eur"> & {
        medianMileageKm: number | string | null;
        askingPriceP25Eur: number | string | null;
        medianAskingPriceEur: number | string | null;
        askingPriceP75Eur: number | string | null;
        observedSoldPriceP25Eur: number | string | null;
        medianObservedSoldPriceEur: number | string | null;
        observedSoldPriceP75Eur: number | string | null;
      }
    >
  >(
    `
      with latest_snapshots as (${latestSnapshotSql()})
      select
        ${categorySql("s.fuel_type_source_label", "fuel")} as "fuelType",
        count(*)::int as "listingCount",
        count(s.asking_price_eur)::int as "askingPriceSampleSize",
        count(s.observed_sold_price_eur)::int as "observedSoldPriceSampleSize",
        (percentile_cont(0.5) within group (order by ${analyticsMileageSql})
          filter (where ${analyticsMileageSql} is not null))::int as "medianMileageKm",
        (percentile_cont(0.25) within group (order by s.asking_price_eur)
          filter (where s.asking_price_eur is not null))::int as "askingPriceP25Eur",
        (percentile_cont(0.5) within group (order by s.asking_price_eur)
          filter (where s.asking_price_eur is not null))::int as "medianAskingPriceEur",
        (percentile_cont(0.75) within group (order by s.asking_price_eur)
          filter (where s.asking_price_eur is not null))::int as "askingPriceP75Eur",
        (percentile_cont(0.25) within group (order by s.observed_sold_price_eur)
          filter (where s.observed_sold_price_eur is not null))::int as "observedSoldPriceP25Eur",
        (percentile_cont(0.5) within group (order by s.observed_sold_price_eur)
          filter (where s.observed_sold_price_eur is not null))::int as "medianObservedSoldPriceEur",
        (percentile_cont(0.75) within group (order by s.observed_sold_price_eur)
          filter (where s.observed_sold_price_eur is not null))::int as "observedSoldPriceP75Eur"
      from latest_snapshots s
      ${appendWhereCondition(whereSql, `${categorySql("s.fuel_type_source_label", "fuel")} is not null`)}
      group by ${categorySql("s.fuel_type_source_label", "fuel")}
      order by "listingCount" desc, "fuelType" asc
      limit 12
    `,
    params,
  );

  return rows.map((row) => ({
    ...row,
    medianMileageKm: nullableNumber(row.medianMileageKm),
    askingPriceP25Eur: nullableNumber(row.askingPriceP25Eur),
    medianAskingPriceEur: nullableNumber(row.medianAskingPriceEur),
    askingPriceP75Eur: nullableNumber(row.askingPriceP75Eur),
    observedSoldPriceP25Eur: nullableNumber(row.observedSoldPriceP25Eur),
    medianObservedSoldPriceEur: nullableNumber(row.medianObservedSoldPriceEur),
    observedSoldPriceP75Eur: nullableNumber(row.observedSoldPriceP75Eur),
  }));
}

async function getSearchCoverage(
  sql: Sql,
  filters: Partial<ListingFiltersQuery>,
  matches: Pick<CoverageMetadata, "sampleSize" | "includesCurrent" | "includesSold">,
): Promise<CoverageMetadata> {
  const coverageState = await getCoverageState(sql, filters.availability);

  return {
    lastRelevantCrawlAt: coverageState.lastRelevantCrawlAt,
    ...matches,
    dataSource: filters.transmission || filters.bodyType ? "search_and_detail_data" : "search_result_data",
    completeness: coverageState.completeness,
  };
}

async function getCoverageState(
  sql: Sql,
  availability: ListingFiltersQuery["availability"] | undefined,
): Promise<Pick<CoverageMetadata, "completeness" | "lastRelevantCrawlAt">> {
  const rows = await sql<{ crawlKind: "current" | "sold"; status: string; finishedAt: string }[]>`
    select distinct on (crawl_kind)
      crawl_kind as "crawlKind",
      case when is_complete then status else 'partial' end as status,
      coalesce(finished_at, updated_at, created_at)::text as "finishedAt"
    from crawl_runs
    where status in ('completed', 'partial')
    order by crawl_kind, coalesce(finished_at, updated_at, created_at) desc
  `;
  const relevantKinds =
    availability === "current"
      ? new Set(["current"])
      : availability === "sold"
        ? new Set(["sold"])
        : new Set(["current", "sold"]);
  const relevantRows = rows.filter((row) => relevantKinds.has(row.crawlKind));

  if (relevantRows.length === 0) {
    return { completeness: "unknown", lastRelevantCrawlAt: null };
  }

  if (relevantRows.length < relevantKinds.size) {
    return {
      completeness: "partial",
      lastRelevantCrawlAt: relevantRows.map((row) => row.finishedAt).sort()[0] ?? null,
    };
  }

  return {
    completeness: relevantRows.some((row) => row.status === "partial") ? "partial" : "complete",
    lastRelevantCrawlAt: relevantRows.map((row) => row.finishedAt).sort()[0] ?? null,
  };
}

function emptyAnalyticsTrend(
  query: ListingSearchQuery,
  summaryAndCoverage: Pick<AnalyticsTrendResponse, "summary" | "coverage">,
): AnalyticsTrendResponse {
  return {
    appliedFilters: query,
    coverage: summaryAndCoverage.coverage,
    summary: summaryAndCoverage.summary,
    charts: {
      marketOverTime: [],
      priceByYear: [],
      priceByMileageBucket: [],
      priceByFuelType: [],
      priceByTransmission: [],
    },
  };
}

async function getQueueBacklog(sql: Sql) {
  const [existsRow] = await sql<{ relationName: string | null }[]>`
    select to_regclass('graphile_worker.jobs')::text as "relationName"
  `;
  if (!existsRow?.relationName) {
    return { pendingJobs: 0, lockedJobs: 0, failedJobs: 0 };
  }

  const [row] = await sql<{ pendingJobs: number; lockedJobs: number; failedJobs: number }[]>`
    select
      count(*) filter (where locked_at is null and attempts < max_attempts)::int as "pendingJobs",
      count(*) filter (where locked_at is not null and attempts < max_attempts)::int as "lockedJobs",
      count(*) filter (where attempts >= max_attempts)::int as "failedJobs"
    from graphile_worker.jobs
  `;

  return {
    pendingJobs: row?.pendingJobs ?? 0,
    lockedJobs: row?.lockedJobs ?? 0,
    failedJobs: row?.failedJobs ?? 0,
  };
}

async function getLatestFailedJobs(
  sql: Sql,
): Promise<AdminCrawlerDiagnosticsResponse["latestFailedJobs"]> {
  const [existsRow] = await sql<{ relationName: string | null }[]>`
    select to_regclass('graphile_worker.jobs')::text as "relationName"
  `;
  if (!existsRow?.relationName) {
    return [];
  }

  const columns = await sql<{ columnName: string }[]>`
    select column_name as "columnName"
    from information_schema.columns
    where table_schema = 'graphile_worker'
      and table_name = 'jobs'
      and column_name in (
        'id',
        'task_identifier',
        'attempts',
        'max_attempts',
        'run_at',
        'last_error',
        'created_at',
        'updated_at'
      )
  `;
  const columnNames = new Set(columns.map((column) => column.columnName));
  for (const requiredColumn of [
    "id",
    "task_identifier",
    "attempts",
    "max_attempts",
    "run_at",
    "last_error",
    "created_at",
    "updated_at",
  ]) {
    if (!columnNames.has(requiredColumn)) {
      return [];
    }
  }

  return sql<AdminCrawlerDiagnosticsResponse["latestFailedJobs"]>`
    select
      id::text,
      task_identifier as "taskIdentifier",
      attempts,
      max_attempts as "maxAttempts",
      run_at::text as "runAt",
      left(last_error, 500) as "lastError",
      created_at::text as "createdAt",
      updated_at::text as "updatedAt"
    from graphile_worker.jobs
    where attempts >= max_attempts
    order by updated_at desc
    limit 10
  `;
}

function latestSnapshotSql() {
  return `
    select snapshot.*, current_listing.current_availability
    from listings current_listing
    join listing_snapshots snapshot on snapshot.id = current_listing.latest_snapshot_id
  `;
}

export function buildFilterWhere(
  filters: Partial<ListingFiltersQuery>,
  options: {
    snapshotAlias?: string;
    startIndex?: number;
    availabilityExpression?: string;
  } = {},
) {
  const snapshotAlias = options.snapshotAlias ?? "s";
  const startIndex = options.startIndex ?? 0;
  const column = (name: string) => `${snapshotAlias}.${name}`;
  const availabilityExpression = options.availabilityExpression ?? column("current_availability");
  const conditions: string[] = [];
  const params: SqlParameter[] = [];
  const add = (condition: string, value: SqlParameter) => {
    params.push(value);
    conditions.push(condition.replace("?", `$${startIndex + params.length}`));
  };

  if (filters.make) {
    add(`${column("make_source_label")} = ?`, filters.make);
  }
  if (filters.model) {
    add(`${column("model_source_label")} = ?`, filters.model);
  }
  if (filters.modelYear !== undefined) {
    add(`${column("year_model")} = ?`, filters.modelYear);
  }
  if (filters.modelYearFrom !== undefined) {
    add(`${column("year_model")} >= ?`, filters.modelYearFrom);
  }
  if (filters.modelYearTo !== undefined) {
    add(`${column("year_model")} <= ?`, filters.modelYearTo);
  }
  if (filters.priceMin !== undefined) {
    add(
      `${validListingPriceSql(snapshotAlias)} >= ?`,
      filters.priceMin,
    );
  }
  if (filters.priceMax !== undefined) {
    add(
      `${validListingPriceSql(snapshotAlias)} <= ?`,
      filters.priceMax,
    );
  }
  if (filters.mileageMin !== undefined) {
    add(`${column("mileage_km")} >= ?`, filters.mileageMin);
  }
  if (filters.mileageMax !== undefined) {
    add(`${column("mileage_km")} <= ?`, filters.mileageMax);
  }
  if (filters.sellerType) {
    add(`${column("seller_type_source_label")} = ?`, filters.sellerType);
  }
  if (filters.fuelType) {
    add(`${categorySql(column("fuel_type_source_label"), "fuel")} = ${categorySql("?", "fuel")}`, filters.fuelType);
  }
  if (filters.transmission) {
    add(`${categorySql(column("transmission_source_label"), "transmission")} = ${categorySql("?", "transmission")}`, filters.transmission);
  }
  if (filters.bodyType) add(`${column("body_type_source_label")} = ?`, filters.bodyType);
  if (filters.engineSizeMin !== undefined) add(`${column("engine_size_l")} >= ?`, filters.engineSizeMin);
  if (filters.engineSizeMax !== undefined) add(`${column("engine_size_l")} <= ?`, filters.engineSizeMax);
  if (filters.activity) {
    const anchor = "(select max(last_seen_at) from listings where current_availability = 'active')";
    if (filters.activity === "firstObserved") conditions.push(`exists (select 1 from listings activity_listing
      where activity_listing.id = ${column("listing_id")} and activity_listing.first_seen_at >= ${anchor} - interval '7 days'
        and activity_listing.first_seen_at <= ${anchor})`);
    else conditions.push(`exists (select 1 from (
      select observed_at, asking_price_eur, lag(asking_price_eur) over(order by observed_at, created_at, id) as previous
      from listing_snapshots where listing_id = ${column("listing_id")} and availability = 'active' and asking_price_eur > 0
    ) changes where asking_price_eur < previous and observed_at >= ${anchor} - interval '7 days' and observed_at <= ${anchor})`);
  }
  if (filters.availability === "current") {
    conditions.push(`${availabilityExpression} = 'active'`);
  }
  if (filters.availability === "sold") {
    conditions.push(`${availabilityExpression} = 'sold'`);
  }
  if (filters.availability === "all") {
    conditions.push(`${availabilityExpression} in ('active', 'sold')`);
  }
  return {
    whereSql: conditions.length > 0 ? `where ${conditions.join(" and ")}` : "",
    params,
  };
}

export function buildCompletedRunTimeWhere(
  filters: Pick<ListingFiltersQuery, "availability" | "from" | "to">,
) {
  const conditions: string[] = [];
  const params: SqlParameter[] = [];
  const add = (condition: string, value: SqlParameter) => {
    params.push(value);
    conditions.push(condition.replace("?", `$${params.length}`));
  };

  conditions.push("cr.status = 'completed'");
  conditions.push("cr.is_complete = true");
  conditions.push("cr.finished_at is not null");
  if (filters.availability === "current") {
    conditions.push("cr.crawl_kind = 'current'");
  }
  if (filters.availability === "sold") {
    conditions.push("cr.crawl_kind = 'sold'");
  }

  if (filters.from) {
    add("cr.finished_at >= ?::date", filters.from);
  } else if (filters.to) {
    add(
      `cr.finished_at >= (?::date - interval '${ANALYTICS_DEFAULT_TREND_LOOKBACK_DAYS} days')`,
      filters.to,
    );
  }
  if (filters.to) {
    add("cr.finished_at < (?::date + interval '1 day')", filters.to);
  }
  if (!filters.from && !filters.to) {
    conditions.push(
      `cr.finished_at >= now() - interval '${ANALYTICS_DEFAULT_TREND_LOOKBACK_DAYS} days'`,
    );
  }

  return {
    whereSql: conditions.length > 0 ? `where ${conditions.join(" and ")}` : "",
    params,
  };
}

function appendWhereCondition(whereSql: string, condition: string) {
  return whereSql ? `${whereSql} and ${condition}` : `where ${condition}`;
}

export function hasSnapshotFilters(filters: Partial<ListingFiltersQuery>) {
  return (
    filters.make !== undefined ||
    filters.model !== undefined ||
    filters.modelYear !== undefined ||
    filters.modelYearFrom !== undefined ||
    filters.modelYearTo !== undefined ||
    filters.priceMin !== undefined ||
    filters.priceMax !== undefined ||
    filters.mileageMin !== undefined ||
    filters.mileageMax !== undefined ||
    filters.sellerType !== undefined ||
    filters.fuelType !== undefined ||
    filters.transmission !== undefined
    || filters.bodyType !== undefined
    || filters.engineSizeMin !== undefined
    || filters.engineSizeMax !== undefined
    || filters.activity !== undefined
  );
}

function intervalToSqlInterval(interval: ListingFiltersQuery["interval"]) {
  switch (interval) {
    case "day":
      return "1 day";
    case "month":
      return "1 month";
    case "week":
    default:
      return "1 week";
  }
}

function listingSort(sort: ListingSearchQuery["sort"]) {
  const values = {
    firstSeenDesc: "l.first_seen_at",
    lastSeenDesc: "l.last_seen_at",
    priceReductionDesc: "reductions.amount",
    priceAsc: validListingPriceSql("s"),
    priceDesc: validListingPriceSql("s"),
    mileageAsc: "s.mileage_km",
    mileageDesc: "s.mileage_km",
    yearDesc: "s.year_model",
    sourceUpdatedDesc: "s.source_updated_date",
  };
  return { value: values[sort], direction: sort.endsWith("Asc") ? "asc" : "desc" };
}

function validAnalyticsMileageSql(alias: string) {
  return `case when ${alias}.mileage_km between 0 and ${ANALYTICS_MAX_MILEAGE_KM} then ${alias}.mileage_km end`;
}

function validListingPriceSql(alias: string) {
  const price = `coalesce(${alias}.asking_price_eur, ${alias}.observed_sold_price_eur)`;
  return `case when ${price} > 0 then ${price} end`;
}

function nullableNumber(value: string | number | null) {
  return value === null ? null : Number(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringValue(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function numberValue(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function equipmentGroupValues(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((item) => {
    if (!isRecord(item)) {
      return [];
    }

    const label = stringValue(item.label);
    const items = Array.isArray(item.items)
      ? item.items.flatMap((entry) => {
          const parsed = stringValue(entry);
          return parsed ? [parsed] : [];
        })
      : [];
    return label && items.length > 0 ? [{ label, items }] : [];
  });
}
