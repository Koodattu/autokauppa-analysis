import { CarTable } from "../car-table";
import { YearMileage } from "./year-mileage";
import Link from "next/link";
import type { ReactNode } from "react";
import type { ResearchResponse } from "@/lib/api";
import {
  formatCurrency,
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
import { researchEvidenceCsv } from "@/lib/research-export";
import { GaugeMark, PriceGauge } from "../price-gauge";
import { ResultSort } from "../result-sort";

export function ResearchSummary({
  data,
  title,
  params,
  children,
  id,
  highestPrice = data.summary.p75 ?? 0,
}: {
  data: ResearchResponse;
  title: string;
  params: WebSearchParams;
  children?: ReactNode;
  id: string;
  /** Compared groups pass the higher 75th percentile, so both gauges share one scale. */
  highestPrice?: number;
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
    <section className="section research-summary" id={id} tabIndex={-1} aria-label={title || "Selected prices"}>
      {title && <h2>{title}</h2>}
      {children}
      {data.mode === "historical" && !data.observedTo ? (
        <p className="research-note">
          No complete observations in this period. Available collection history: {formatDate(data.historyFrom)}–
          {formatDate(data.historyTo)}. Earlier prices are not estimated.
        </p>
      ) : (
        <dl className="figures">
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
              <dt><GaugeMark of="median" />{basis}</dt>
              <dd>{formatCurrency(data.summary.median)}</dd>
            </div>
          )}
          <div>
            <dt><GaugeMark of="range" />{split ? "Middle 50% · combined" : "Middle 50%"}</dt>
            <dd>
              {data.summary.p25 === null || data.summary.p75 === null
                ? "–"
                : `${formatCurrency(data.summary.p25)}–${formatCurrency(data.summary.p75)}`}
            </dd>
            {data.summary.p75 !== null && (
              <dd>
                <PriceGauge p25={data.summary.p25} median={data.summary.median} p75={data.summary.p75} to={highestPrice * 1.25} />
              </dd>
            )}
            {split && data.summary.median !== null && (
              <small><GaugeMark of="median" />Combined median {formatCurrency(data.summary.median)}</small>
            )}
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
      <details className="disclosure">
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
  // One shared scale lets every feature be compared with the others.
  const highest = Math.max(1, ...groups.flatMap(([, , rows]) => rows.map((row) => row.p75 ?? 0)));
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

      <div className="two-columns">
        <section className="section">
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
        <section className="section">
          <h3>Price versus mileage</h3>
          <PriceMileagePlot data={{ points: data.points, summary: data.summary }} params={params} />
        </section>
      </div>
      <section className="section feature-prices">
        <h3><GaugeMark of="median" />Median and <GaugeMark of="range" />middle 50% by feature</h3>
        <div>
          {groups.map(([title, key, rows]) => (
            <section key={key}>
              <h4>{title}</h4>
              <ul>
                {rows.map((row) => (
                  <li key={row.label}>
                    <Link href={researchHref(params, { [key]: row.label })}>{row.label}</Link>
                    <PriceGauge p25={row.p25} median={row.median} p75={row.p75} to={highest} />
                    <strong>{formatCurrency(row.median)}</strong>
                    <small>
                      {formatNumber(row.count)} {row.count === 1 ? "price" : "prices"}
                      {row.count < 5 ? " · small sample" : ""} · Median {row.medianYear ?? "year unknown"},{" "}
                      {formatKm(row.medianMileage)}
                    </small>
                    <small>
                      {formatCurrency(row.p25)}–{formatCurrency(row.p75)}
                    </small>
                  </li>
                ))}
              </ul>
              {!rows.length && <p>No known {title.toLowerCase()} with prices in this scope.</p>}
            </section>
          ))}
        </div>
      </section>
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
    <section className="section results" id={evidenceId} tabIndex={-1}>
      <div className="results-heading">
        <div>
          <h2>{comparison ? "Comparison listings" : "Matching listings"}</h2>
          {data.evidence.length > 0 && (
            <p>
              This page only: {formatNumber(data.evidence.length)} of {formatNumber(data.coverage.sampleSize)} matching
              listings
            </p>
          )}
        </div>
        {data.coverage.sampleSize > 0 && (
          <div className="heading-actions">
            <ResultSort href={href} scope={comparison ? "comparison" : "primary"} />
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
      </div>
      {data.mode === "historical" && <p className="muted">Prices are historical. Photos and linked details show the latest listing.</p>}
      <div
        className="table-scroll"
        role="region"
        aria-label={`${comparison ? "Comparison" : "Primary"} listing evidence table`}
        tabIndex={0}
      >
        {data.evidence.length > 0 && (
          <CarTable
            cars={data.evidence}
            hrefFor={(id) => researchListingHref(id, params, comparison)}
            label={comparison ? "Comparison listings" : "Matching listings"}
            mixedPrices={data.coverage.includesCurrent && data.coverage.includesSold}
            historical={data.mode === "historical"}
          />
        )}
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
