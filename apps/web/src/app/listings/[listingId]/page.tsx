import { CarTable } from "../../car-table";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ApiError,
  getPublicListingDetail,
  type PublicListingDetailResponse,
} from "@/lib/server-api";
import { safeListingsReturnHref } from "@/lib/url-filter-navigation";
import {
  formatCurrency,
  formatListingPrice,
  formatDate,
  formatDateOnly,
  formatDateTime,
  formatKm,
  formatNumber,
  labelAvailability,
} from "@/lib/format";
import { SiteHeader } from "../../site-header";
import { ListingGallery } from "./listing-gallery";
import { LazyListingHistoryChart } from "./lazy-listing-history-chart";
import { GaugeMark, PriceGauge } from "../../price-gauge";
import { SaveCar } from "../../saved-workspace";
import { Icon } from "../../ui-icon";
import { RetryButton } from "../../retry-button";

type PageProps = {
  params: Promise<{ listingId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ListingPage({ params, searchParams }: PageProps) {
  const [{ listingId }, query] = await Promise.all([params, searchParams]);
  const listingsHref = safeListingsReturnHref(query.returnTo);
  const returnLabel = listingsHref.endsWith("#saved-workspace") ? "Back to saved workspace" : listingsHref.startsWith("/compare") ? "Back to comparison" : listingsHref.startsWith("/analyze") ? "Back to price research" : listingsHref === "/listings" ? "Listings" : "Matching listings";
  let data: PublicListingDetailResponse;
  try {
    data = await getPublicListingDetail(listingId);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      notFound();
    }
    if (error instanceof ApiError && [429, 503, 504].includes(error.status)) {
      return <main className="shell public-shell"><SiteHeader active="listings" />
        <section className="panel page-error"><h1>Listing is temporarily unavailable</h1>
          <p>Please wait a moment and try again.</p>
          <RetryButton />
          <p><Link href={listingsHref}>{returnLabel}</Link></p>
        </section>
      </main>;
    }
    throw error;
  }

  const title =
    [data.listing.make, data.listing.model, data.listing.yearModel].filter(Boolean).join(" ") ||
    "Unknown listing";
  const details = data.vehicleDetails;
  const detailGroups = details ? vehicleDetailGroups(details) : [];
  const sourceUpdatedDate = details?.sourceUpdatedDate ?? data.listing.sourceUpdatedDate;
  const recordedPrices = data.history.map((row) => row.askingPriceEur ?? row.observedSoldPriceEur).filter((price) => (price ?? 0) > 0);
  // An unchanged price is one sentence, not a flat line.
  const priceChanged = new Set(recordedPrices).size > 1;

  return (
    <main className="shell public-shell">
      <SiteHeader active="listings" />

      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href={listingsHref}><Icon name="back" />{returnLabel}</Link>
      </nav>

      <section className="page-heading">
        <div>
          <h1>{title}</h1>
          <p>
            {[data.listing.seller, data.listing.sellerType].filter(Boolean).join(" · ") || "Seller unknown"}
            {" · "}Nettiauto #{data.listing.sourceListingId}
          </p>
        </div>
        <div className="heading-actions">
          <SaveCar id={data.listing.listingId} title={title} />
          {data.listing.sourceAttribution.sourceUrl ? (
            <a
              className="button-link"
              href={data.listing.sourceAttribution.sourceUrl}
              rel="nofollow noreferrer"
              target="_blank"
            >
              Open on Nettiauto<Icon name="external" />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : null}
        </div>
      </section>

      <div className="listing-hero">
        {data.imageMetadata.length > 0 && <ListingGallery images={data.imageMetadata} title={title} />}
        <div className="listing-side">
        <aside className="listing-summary pane">
          <div className="listing-price">
            <div className="sticker">
              <span className="price-label">
                {data.listing.availability === "sold" ? "Price shown on sold ad" : "Asking price"}
                <span>{labelAvailability(data.listing.availability)}</span>
              </span>
              <strong className="price-value">{formatListingPrice(data.listing.askingPriceEur ?? data.listing.observedSoldPriceEur)}</strong>
            </div>
            <PricePosition context={data.marketContext} price={data.listing.askingPriceEur ?? data.listing.observedSoldPriceEur} />
            {data.listing.availability === "sold" && <p>The actual sale price is unknown.</p>}
          </div>
          <dl className="summary-list">
            <SummaryRow label="Mileage" value={formatKm(data.listing.mileageKm)} />
            <SummaryRow label="Fuel" value={details?.fuelTypeSourceLabel ?? "–"} />
            <SummaryRow label="Transmission" value={details?.transmissionSourceLabel ?? "–"} />
            {sourceUpdatedDate && <SummaryRow label="Updated on source" value={formatDateOnly(sourceUpdatedDate)} />}
            <SummaryRow label="First observed" value={formatDateTime(data.listing.firstSeenAt)} />
            <SummaryRow label="Last observed" value={formatDateTime(data.listing.lastSeenAt)} />
          </dl>
          {!data.imageMetadata.length && <small className="muted">No images observed</small>}
        </aside>
        <section className="pane history-panel" id="history">
          <div className="pane-head">
          <h2>Price history</h2>
          <span className="pane-meta">
            {data.history.length === 500 ? "Latest " : ""}{formatNumber(data.history.length)} {data.history.length === 1 ? "observation" : "observations"}
            {" · "}{formatNumber(data.marketContext.observedDays)} {data.marketContext.observedDays === 1 ? "day" : "days"} from first to last
            {" · "}{formatNumber(data.marketContext.recordedPriceChangeCount)} recorded price {data.marketContext.recordedPriceChangeCount === 1 ? "change" : "changes"}
          </span>
          </div>
          {data.history.length === 0 ? (
            <p className="muted">No history recorded.</p>
          ) : (
            <>
              <HistoryInsight history={data.history} />
              {priceChanged && <LazyListingHistoryChart history={data.history} />}
              <details className="disclosure"><summary>View recorded observations</summary><div className="table-scroll" tabIndex={0} role="region" aria-label="Listing observations">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Observed</th>
                      <th scope="col">Availability</th>
                      <th scope="col">Price</th>
                      <th scope="col">Mileage</th>
                      <th scope="col">Updated on source</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.history.map((row, index) => (
                      <tr key={`${row.observedAt}-${index}`}>
                        <td>{formatDateTime(row.observedAt)}</td>
                        <td>{labelAvailability(row.availability)}</td>
                        <td>{formatListingPrice(row.askingPriceEur ?? row.observedSoldPriceEur)}</td>
                        <td>{formatKm(row.mileageKm)}</td>
                        <td>{formatDateOnly(row.sourceUpdatedDate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div></details>
            </>
          )}
        </section>
        </div>
        {detailGroups.length > 0 ? (
          <section id="specs" className="pane spec-groups" aria-label="Vehicle details">
            {detailGroups.map((group) => (
              <section key={group.title}>
                <div className="pane-head"><h2>{group.title}</h2></div>
                <dl className="summary-list">
                  {group.rows.map((row) => <SummaryRow key={row.label} label={row.label} value={row.value} />)}
                </dl>
              </section>
            ))}
          </section>
        ) : null}
      </div>
      <MarketContext context={data.marketContext} price={data.listing.askingPriceEur ?? data.listing.observedSoldPriceEur} returnTo={listingsHref} />

      <div className="listing-panes">
      {details?.equipmentGroups?.length ? (
        <section className="pane">
          <div className="pane-head"><h2>Equipment</h2></div>
          <div className="equipment-groups">
            {details.equipmentGroups.map((group) => (
              <section key={group.label}>
                <h3>{group.label}</h3>
                <ul>
                  {group.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </section>
      ) : null}

      {details?.sellerNotes ? (
        <section className="pane seller-notes">
          <div className="pane-head"><h2>Seller notes</h2></div>
          <div className="notes">
            {details.sellerNotes.split(/\n\s*\n/).map((paragraph, index) => <p key={index}>{paragraph.trim()}</p>)}
          </div>
        </section>
      ) : null}
      </div>
    </main>
  );
}

function MarketContext({ context, price, returnTo }: { context: PublicListingDetailResponse["marketContext"]; price: number | null; returnTo: string }) {
  const priceBasis = context.priceBasis === "asking"
    ? "asking price"
    : context.priceBasis === "observed_sold"
      ? "price on sold listings"
      : "price";
  return (
    <section id="peers" className="pane market-context-panel" aria-labelledby="market-context-title">
      <div className="pane-head">
        <h2 id="market-context-title">Comparable cars</h2>
        <span className="pane-meta">Same make and model, similar year and mileage</span>
        {context.comparisonHref && <Link className="button-link secondary-button" href={context.comparisonHref}>Adjust the comparison group</Link>}
      </div>
      <dl className="figures">
        <SummaryRow label={`Median ${priceBasis}`} value={formatCurrency(context.medianPriceEur)} />
        <SummaryRow label="Middle 50%" value={formatPriceRange(context.priceP25Eur, context.priceP75Eur)} />
        <SummaryRow label="Comparable prices" value={formatNumber(context.sampleSize)} />
        <SummaryRow label="At or below this price" value={context.pricePercentile === null ? "–" : `${formatNumber(context.pricePercentile)}%`} />
      </dl>
      {context.sampleSize > 0 && context.sampleSize < 5 ? (
        <p className="caution">Too few prices to rank this car. Check the individual listings.</p>
      ) : null}
      {context.comparableListings?.length ? (
        <div className="table-scroll" role="region" aria-label="Comparable car table" tabIndex={0}>
          <CarTable
            cars={context.comparableListings}
            hrefFor={(id) => `/listings/${id}?${new URLSearchParams({ returnTo })}`}
            label="Comparable cars"
            reference={price !== null && price > 0
              ? { label: "vs this car", title: "Compared with the price of this listing", priceFor: () => price }
              : null}
          />
        </div>
      ) : null}
      {!context.sampleSize && <p>No other priced listings meet these comparison criteria.</p>}
    </section>
  );
}

function PricePosition({ context, price }: { context: PublicListingDetailResponse["marketContext"]; price: number | null }) {
  if (price === null || price <= 0) return <p>No usable price is recorded for this listing. Inspect comparable cars below.</p>;
  if (context.medianPriceEur === null || context.sampleSize < 5) return <p>At least five comparable prices are needed to rank this car.</p>;
  const difference = price - context.medianPriceEur;
  const low = Math.min(price, context.priceP25Eur ?? price) * 0.9;
  const high = Math.max(price, context.priceP75Eur ?? price) * 1.1;
  return <div className="price-position">
    <p className="price-verdict">{difference === 0
      ? "Same as the comparable median"
      : <><strong>{formatCurrency(Math.abs(difference))} {difference > 0 ? "above" : "below"}</strong> the comparable median</>}</p>
    <PriceGauge p25={context.priceP25Eur} median={context.medianPriceEur} p75={context.priceP75Eur} price={price} from={low} to={high}
      label={`This listing ${formatCurrency(price)}. Middle 50% ${formatCurrency(context.priceP25Eur)} to ${formatCurrency(context.priceP75Eur)}. Median ${formatCurrency(context.medianPriceEur)}.`} />
    <ul className="gauge-key" aria-hidden="true">
      <li><GaugeMark of="car" />This car</li>
      <li><GaugeMark of="median" />Median {formatCurrency(context.medianPriceEur)}</li>
      <li><GaugeMark of="range" />Middle 50% {formatPriceRange(context.priceP25Eur, context.priceP75Eur)}</li>
    </ul>
    <p>Based on <a href="#peers">{formatNumber(context.sampleSize)} comparable prices</a></p>
  </div>;
}

function formatPriceRange(low: number | null, high: number | null) {
  return low === null || high === null ? "–" : `${formatCurrency(low)}–${formatCurrency(high)}`;
}

function HistoryInsight({ history }: { history: PublicListingDetailResponse["history"] }) {
  const prices = history.map((row) => row.askingPriceEur).filter((price): price is number => price !== null && price > 0);

  if (prices.length === 0) {
    return <p className="history-insight">No asking price recorded.</p>;
  }

  if (prices.length === 1) {
    return <p className="history-insight">Only one asking price recorded.</p>;
  }

  const first = prices[0];
  const last = prices[prices.length - 1];
  const difference = last - first;
  if (difference === 0) {
    const allPricesMatch = prices.every((price) => price === first);
    return (
      <p className="history-insight">
        {allPricesMatch
          ? `The asking price stayed the same across ${formatNumber(prices.length)} observations.`
          : "The asking price changed and then returned to its starting value."}
      </p>
    );
  }

  return (
    <p className="history-insight">
      The last recorded asking price is <strong>{formatCurrency(Math.abs(difference))} {difference > 0 ? "higher" : "lower"}</strong> than the first shown here.
    </p>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function vehicleDetailGroups(details: NonNullable<PublicListingDetailResponse["vehicleDetails"]>) {
  return [
    {
      title: "Vehicle",
      rows: compactRows([
        ["Location", details.sourceLocationLabel],
        ["Registration number", details.registrationNumber],
        ["Vehicle type", details.vehicleTypeSourceLabel],
        ["Body type", details.bodyTypeSourceLabel],
        ["Color", details.colorSourceLabel],
        ["First registration", formatOptionalDate(details.firstRegistrationDate)],
        ["Inspection", details.inspectionDateLabel],
        ["Office fee", details.officeFeeEur === null ? null : formatCurrency(details.officeFeeEur)],
      ]),
    },
    {
      title: "Powertrain",
      rows: compactRows([
        ["Engine", details.engineSourceLabel],
        ["Fuel", details.fuelTypeSourceLabel],
        ["Transmission", details.transmissionSourceLabel],
        ["Drivetrain", details.drivetrainSourceLabel],
        ["Power", formatPower(details.powerKw, details.powerHp)],
        ["Energy class", details.energyEfficiencyClassSourceLabel],
        ["City consumption", formatConsumption(details.fuelConsumptionCityL100Km)],
        ["Highway consumption", formatConsumption(details.fuelConsumptionHighwayL100Km)],
        ["Combined consumption", formatConsumption(details.fuelConsumptionCombinedL100Km)],
        [
          "Consumption",
          details.fuelConsumptionCityL100Km === null &&
          details.fuelConsumptionHighwayL100Km === null &&
          details.fuelConsumptionCombinedL100Km === null
            ? details.fuelConsumptionSourceLabel
            : null,
        ],
        ["CO₂", formatUnit(details.co2GKm, "g/km")],
        ["Top speed", formatUnit(details.topSpeedKmh, "km/h")],
        ["0–100 km/h", formatUnit(details.acceleration0To100S, "s")],
      ]),
    },
    {
      title: "Dimensions and capacity",
      rows: compactRows([
        ["Seats", formatCount(details.seatCount)],
        ["Doors", formatCount(details.doorCount)],
        ["Steering", details.steeringSideSourceLabel],
        ["Curb weight", formatUnit(details.curbWeightKg, "kg")],
        ["Gross weight", formatUnit(details.grossWeightKg, "kg")],
        ["Braked towing mass", formatUnit(details.towingWeightBrakedKg, "kg")],
        ["Unbraked towing mass", formatUnit(details.towingWeightUnbrakedKg, "kg")],
      ]),
    },
  ].filter((group) => group.rows.length > 0);
}

function compactRows(rows: Array<[string, string | null]>) {
  return rows
    .filter((row): row is [string, string] => Boolean(row[1]))
    .map(([label, value]) => ({ label, value }));
}

function formatOptionalDate(value: string | null) {
  return value ? formatDate(value) : null;
}

function formatConsumption(value: number | null) {
  return value === null ? null : `${formatNumber(value)} l/100 km`;
}

function formatPower(powerKw: number | null, powerHp: number | null) {
  const values = [formatUnit(powerKw, "kW"), formatUnit(powerHp, "hp")].filter(Boolean);
  return values.length > 0 ? values.join(" / ") : null;
}

function formatCount(value: number | null) {
  return value === null ? null : formatNumber(value);
}

function formatUnit(value: number | null, unit: string) {
  return value === null ? null : `${formatNumber(value)} ${unit}`;
}
