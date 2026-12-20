import { CarPhoto } from "../car-photo";
import { YearMileage } from "./year-mileage";
import Link from "next/link";
import type { ReactNode } from "react";
import type { ResearchResponse } from "@/lib/api";
import {
  formatCurrency,
  formatListingPrice,
  formatPriceBand,
  formatDate,
  formatDateTime,
  formatKm,
  formatNumber,
} from "@/lib/format";
import { comparisonParams, researchHref, researchListingHref } from "@/lib/research-navigation";
import { selectedFilterLabels } from "@/lib/market-scope";
import { singleSearchParam, type WebSearchParams } from "@/lib/url-filter-navigation";
import { PriceMileagePlot } from "./research-scatter";
import { SaveCar } from "../saved-workspace";
import { researchEvidenceCsv } from "@/lib/research-export";
import { ResultSort } from "../result-sort";

export function ResearchSummary({
  data,
  title,
  params,
  children,
  id,
}: {
  data: ResearchResponse;
  title: string;
  params: WebSearchParams;
  children?: ReactNode;
  id: string;
}) {
  const basis =
    data.coverage.includesSold || singleSearchParam(params.availability) === "sold"
      ? data.coverage.includesCurrent
        ? "Median listing price"
        : "Median shown on sold ads"
      : "Median asking price";
  const prices = (n = 0) =>
    formatNumber(n) + (n === 1 ? " price" : " prices") + (n > 0 && n < 5 ? " · small sample" : "");
  const split = params.availability === "all" && data.summary.askingCount !== undefined;
  const date = data.mode === "historical" ? formatDate(data.observedTo) : formatDateTime(data.observedTo);
  return (
    <section className="panel research-summary" id={id} tabIndex={-1} aria-label={title || "Selected prices"}>
      {title && <h2>{title}</h2>}
      {children}
      {data.mode === "historical" && !data.observedTo ? (
        <p className="research-note">
          No complete observations in this period. Available collection history: {formatDate(data.historyFrom)}–
          {formatDate(data.historyTo)}. Earlier prices are not estimated.
        </p>
      ) : (
        <dl className="research-metrics">
          {split ? (
            <>
              <div>
                <dt>Median asking</dt>
                <dd>{formatCurrency(data.summary.askingMedian ?? null)}</dd>
                <small>{prices(data.summary.askingCount)}</small>
              </div>
              <div>
                <dt>Median on sold listings</dt>
                <dd>{formatCurrency(data.summary.soldMedian ?? null)}</dd>
                <small>{prices(data.summary.soldCount)}</small>
              </div>
            </>
          ) : (
            <div>
              <dt>{basis}</dt>
              <dd>{formatCurrency(data.summary.median)}</dd>
            </div>
          )}
          <div>
            <dt>{split ? "Middle 50% · combined" : "Middle 50%"}</dt>
            <dd>
              {data.summary.p25 === null || data.summary.p75 === null
                ? "–"
                : `${formatCurrency(data.summary.p25)}–${formatCurrency(data.summary.p75)}`}
            </dd>
          </div>
          {!split && (
            <div>
              <dt>Priced listings</dt>
              <dd>{formatNumber(data.summary.count)}</dd>
            </div>
          )}
          <div>
            <dt>Median mileage</dt>
            <dd>{formatKm(data.summary.medianMileage)}</dd>
          </div>
          <div>
            <dt>Median model year</dt>
            <dd>{data.summary.medianYear ?? "–"}</dd>
          </div>
        </dl>
      )}
      {data.summary.count < 5 && (data.mode === "current" || data.observedTo) && (
        <p className="research-note">
          {data.summary.count
            ? "Very few comparable prices. Use the individual listings as evidence."
            : "No priced listings match these filters. Change cars or dates."}
        </p>
      )}
      {split && data.coverage.includesCurrent && data.coverage.includesSold && (
        <p className="scope-note">Breakdowns combine asking prices and prices on sold listings.</p>
      )}
      {data.coverage.completeness === "unknown" && data.mode === "current" && (
        <p className="scope-note">Latest observations may cover only part of the market.</p>
      )}

      {data.coverage.completeness === "partial" && (
        <p className="research-note">Only part of the requested availability was observed in this period.</p>
      )}
      <details className="chart-data">
        <summary>
          {data.mode === "historical" ? "Collections through" : "Last observed"} {date} · Coverage
        </summary>
        {data.mode === "historical" && data.observedFrom && (
          <p>
            Collections from {formatDate(data.observedFrom)} to {formatDate(data.observedTo)}
          </p>
        )}
        <p>
          {formatNumber(data.coverage.sampleSize)} matching listings. Mileage {formatNumber(data.fields.mileage)} · Year{" "}
          {formatNumber(data.fields.year)} · Fuel {formatNumber(data.fields.fuel)} · Transmission{" "}
          {formatNumber(data.fields.transmission)} · Body {formatNumber(data.fields.body)}.
        </p>
        <p>
          Missing features can make filtered samples unrepresentative. Prices are listing evidence, not transaction
          prices. Historical values use stored snapshots; older records may include later enrichment. Model year is not
          a verified manufacture date.
        </p>
      </details>
    </section>
  );
}

export function ResearchExploration({
  data,
  params,
  comparing = false,
}: {
  data: ResearchResponse;
  params: WebSearchParams;
  comparing?: boolean;
}) {
  const maxBand = Math.max(1, ...data.priceBands.map((band) => band.count));
  const priceFloor = Number(singleSearchParam(params.priceMin));
  const priceCeiling = Number(singleSearchParam(params.priceMax) || Infinity);
  const groups = [
    ["Fuel", "fuelType", data.fuels],
    ["Transmission", "transmission", data.transmissions],
    ["Body style", "bodyType", data.bodies],
  ] as const;
  return (
    <section className="analysis-chapter" id="research-exploration">
      <h2>{comparing ? "Price factors for the primary group" : "What shapes the price?"}</h2>
      {comparing && (
        <p className="research-scope">
          {selectedFilterLabels(params, "analytics").join(" · ")}
          {data.mode === "current" &&
            (data.observedTo ? ` · Last observed ${formatDate(data.observedTo)}` : " · Latest stored listings")}
        </p>
      )}

      <div className="analytics-grid">
        <section className="chart-panel">
          <h3>Price distribution</h3>
          <div className="distribution-bars">
            {data.priceBands.map((band) => {
              const from = Math.max(band.from, priceFloor);
              const to = Math.min(band.to ?? Infinity, priceCeiling + 1);
              const priceMax = Number.isFinite(to) ? to - 1 : undefined;
              return (
                <Link key={band.from} href={researchHref(params, { priceMin: from, priceMax })}>
                  <span>{formatPriceBand(from, Number.isFinite(to) ? to : null)}</span>
                  <span className="distribution-track">
                    <span style={{ width: `${(band.count / maxBand) * 100}%` }} />
                  </span>
                  <strong>{formatNumber(band.count)}</strong>
                </Link>
              );
            })}
            {!data.priceBands.length && <p>No priced listings in this scope.</p>}
          </div>
        </section>
        <section className="chart-panel">
          <h3>Price versus mileage</h3>
          <PriceMileagePlot data={{ points: data.points, summary: data.summary }} params={params} />
        </section>
      </div>
      <h3>Median and middle 50% by feature</h3>
      <div className="research-feature-grid">
        {groups.map(([title, key, rows]) => (
          <section className="panel" key={key}>
            <h3>{title}</h3>
            <ul className="feature-groups">
              {rows.map((row) => (
                <li key={row.label}>
                  <Link href={researchHref(params, { [key]: row.label })}>{row.label}</Link>
                  <strong>{formatCurrency(row.median)}</strong>
                  <small>
                    {formatCurrency(row.p25)}–{formatCurrency(row.p75)} · {row.count} prices
                    {row.count < 5 ? " · small sample" : ""}
                    <br />
                    Median model year {row.medianYear ?? "unknown"} · {formatKm(row.medianMileage)}
                  </small>
                </li>
              ))}
            </ul>
            {!rows.length && <p>No known {title.toLowerCase()} with prices in this scope.</p>}
          </section>
        ))}
      </div>
      <YearMileage rows={data.yearMileage} params={params} />
    </section>
  );
}

export function ResearchEvidence({
  data,
  params,
  comparison = false,
}: {
  data: ResearchResponse;
  params: WebSearchParams;
  comparison?: boolean;
}) {
  const evidenceId = comparison ? "comparison-evidence" : "research-evidence";
  const href = researchHref(params, { page: data.evidencePage }, comparison);
  return (
    <section className="panel research-evidence" id={evidenceId} tabIndex={-1}>
      <h2>{comparison ? "Comparison listings" : "Matching listings"}</h2>
      {data.mode === "historical" && <p>Prices are historical. Photos and linked details show the latest listing.</p>}
      {data.coverage.sampleSize > 0 && (
        <div className="evidence-toolbar">
          <ResultSort key={href} href={href} scope={comparison ? "comparison" : "primary"} />
          {data.evidence.length > 0 && (
            <a
              className="button-link secondary-button"
              download={`nettiauto-${comparison ? "comparison" : "primary"}-${data.mode}-page-${data.evidencePage}.csv`}
              href={`data:text/csv;charset=utf-8,${encodeURIComponent(researchEvidenceCsv(data, params, comparison))}`}
            >
              Download CSV
            </a>
          )}
        </div>
      )}
      {data.evidence.length > 0 && (
        <small className="muted evidence-scope">
          This page only: {formatNumber(data.evidence.length)} of {formatNumber(data.coverage.sampleSize)} matching
          listings
        </small>
      )}
      <div
        className="chart-table-wrap"
        role="region"
        aria-label={`${comparison ? "Comparison" : "Primary"} listing evidence table`}
        tabIndex={0}
      >
        <table className="chart-table evidence-cars">
          <thead>
            <tr>
              <th scope="col">Car</th>
              <th scope="col">Price</th>
              <th scope="col">Mileage</th>
              <th scope="col">Features</th>
              <th scope="col">Observed</th>
              {data.mode === "current" && <th scope="col">Save / compare</th>}
            </tr>
          </thead>
          <tbody>
            {data.evidence.map((car) => (
              <tr key={car.listingId}>
                <td>
                  <Link
                    className="listing-link"
                    prefetch={false}
                    href={researchListingHref(car.listingId, params, comparison)}
                    target={data.mode === "historical" ? "_blank" : undefined}
                  >
                    <CarPhoto src={car.thumbnailUrl} />
                    <span>
                      {car.make} {car.model} {car.yearModel}
                      {data.mode === "historical" ? " ↗" : ""}
                    </span>
                  </Link>
                </td>
                <td>
                  {formatListingPrice(car.askingPriceEur ?? car.observedSoldPriceEur)}
                  <small>{car.availability === "sold" ? "Shown on sold listing" : "Asking"}</small>
                </td>
                <td>{formatKm(car.mileageKm)}</td>
                <td>{[car.fuelType, car.transmission, car.bodyType].filter(Boolean).join(" · ") || "Not recorded"}</td>
                <td>{formatDate(car.lastSeenAt)}</td>
                {data.mode === "current" && (
                  <td>
                    <SaveCar id={car.listingId} title={`${car.make} ${car.model} ${car.yearModel}`} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!data.evidence.length &&
        (data.evidencePage > data.evidencePages ? (
          <p>
            This evidence page is no longer available.{" "}
            <Link href={`${researchHref(params, { page: 1 }, comparison)}#${evidenceId}`}>
              Return to the first evidence page
            </Link>
            .
          </p>
        ) : (
          <p>No listings recorded for these filters and dates.</p>
        ))}
      <nav className="pagination" aria-label={comparison ? "Comparison evidence pages" : "Evidence pages"}>
        {data.evidencePage > 1 && (
          <Link href={`${researchHref(params, { page: data.evidencePage - 1 }, comparison)}#${evidenceId}`}>
            Previous
          </Link>
        )}
        <span>
          Page {data.evidencePage} of {data.evidencePages}
        </span>
        {data.evidencePage < Math.min(data.evidencePages, 1000) && (
          <Link href={`${researchHref(params, { page: data.evidencePage + 1 }, comparison)}#${evidenceId}`}>Next</Link>
        )}
      </nav>
      {data.evidencePages > 1000 && (
        <p>
          Narrow the vehicle filters to inspect results beyond the first 25,000 listings. Summaries include the full
          matching sample.
        </p>
      )}
      {comparison && (
        <Link href={researchHref(comparisonParams(params))}>Explore this comparison as the primary group</Link>
      )}
    </section>
  );
}
