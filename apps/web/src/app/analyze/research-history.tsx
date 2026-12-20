"use client";

import Link from "next/link";
import { memo, useState } from "react";
import type { AnalyticsTimeSeriesResponse } from "@/lib/api";
import { formatCurrency, formatDate, formatMonthDay, formatMonthYear, formatNumber } from "@/lib/format";
import { researchHref } from "@/lib/research-navigation";
import type { WebSearchParams } from "@/lib/url-filter-navigation";

const monthLabel = new Intl.DateTimeFormat("en-FI", { month: "short", year: "numeric", timeZone: "UTC" });

type Series = AnalyticsTimeSeriesResponse;
type Point = Series["marketOverTime"][number];
type Lane = "asking" | "sold" | "first-sold";
const names = { asking: "Asking", sold: "Sold archive", "first-sold": "First seen sold" };

function count(p: Point, lane: Lane) {
  if (lane === "first-sold") return p.firstSeenSoldPriceSampleSize ?? 0;
  return lane === "asking" ? p.askingPriceSampleSize : p.observedSoldPriceSampleSize;
}

function price(p: Point, lane: Lane, average: boolean) {
  if (lane === "first-sold") return (average ? p.averageFirstSeenSoldPriceEur : p.medianFirstSeenSoldPriceEur) ?? null;
  return lane === "asking"
    ? ((average ? p.averageAskingPriceEur : p.medianAskingPriceEur) ?? null)
    : ((average ? p.averageObservedSoldPriceEur : p.medianObservedSoldPriceEur) ?? null);
}

function periodHref(params: WebSearchParams, series: Series, point: Point, comparison: boolean) {
  const { interval, from, to } = series.appliedFilters;
  const end = new Date(point.bucket + "T00:00:00Z");
  if (interval === "month") end.setUTCMonth(end.getUTCMonth() + 1);
  else end.setUTCDate(end.getUTCDate() + (interval === "week" ? 7 : 1));
  end.setUTCDate(end.getUTCDate() - 1);
  const last = end.toISOString().slice(0, 10);
  return (
    researchHref(
      params,
      {
        from: from && from > point.bucket ? from : point.bucket,
        to: to && to < last ? to : last,
        activity: undefined,
      },
      comparison,
    ) + (comparison ? "#comparison-research" : "#primary-research")
  );
}

function extent(groups: Series[], average: boolean) {
  const values = groups.flatMap(group => {
    const lanes = priceLanes(group);
    return group.marketOverTime.flatMap(p => lanes.map(lane => price(p, lane, average)).filter(v => v !== null));
  });
  if (!values.length) return [0, 1000];
  const low = Math.min(...values),
    high = Math.max(...values);
  const unit = Math.max(1, (high - low) / 4, high * 0.01);
  const scale = 10 ** Math.floor(Math.log10(unit));
  const step = Math.ceil(unit / scale) * scale;
  const min = Math.max(0, Math.floor(low / step) * step - (high === low ? step : 0));
  return [min, Math.max(min + 4 * step, Math.ceil(high / step) * step)];
}

export function ResearchHistory({
  primary,
  comparison,
  params,
  overview = false,
}: {
  primary: Series;
  comparison: Series | null;
  params: WebSearchParams;
  overview?: boolean;
}) {
  const groups = comparison ? [primary, comparison] : [primary];
  const hasMeans = groups.every((group) =>
    group.marketOverTime.every(
      (p) => p.averageAskingPriceEur !== undefined && p.averageObservedSoldPriceEur !== undefined,
    ),
  );
  const [stat, setStat] = useState(overview ? "Average" : "Median");
  const average = hasMeans && stat === "Average";
  const [low, high] = extent(groups, average);
  return (
    <section id="research-trend" className="trend">
      {!comparison && !overview && <span id="primary-research" className="trend-anchor" />}
      <div className="trend-heading">
        <h2>{overview ? "Monthly prices" : "Price history"}</h2>
        {hasMeans && (
          <div className="switcher" role="group" aria-label="Price statistic">
            {["Average", "Median"].map((label) => (
              <button key={label} type="button" aria-pressed={stat === label} onClick={() => setStat(label)}>
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className={comparison ? "research-history-grid" : ""}>
        {groups.map((series, index) => (
          <PriceSeries
            key={JSON.stringify(series.appliedFilters) + index}
            series={series}
            compare={index === 1}
            paired={!!comparison}
            params={params}
            average={average}
            low={low}
            high={high}
          />
        ))}
      </div>
    </section>
  );
}

function PriceSeries({
  series,
  compare,
  paired,
  params,
  average,
  low,
  high,
}: {
  series: Series;
  compare: boolean;
  paired: boolean;
  params: WebSearchParams;
  average: boolean;
  low: number;
  high: number;
}) {
  const { marketOverTime: rows, appliedFilters: filters } = series;
  const { interval, availability } = filters;
  const [cursor, setCursor] = useState<number | null>(null);
  const index = Math.min(cursor ?? rows.length - 1, rows.length - 1);
  const row = rows[index];
  const lanes = priceLanes(series);
  const x = (i: number) => (rows.length === 1 ? 50 : (i * 100) / (rows.length - 1));
  const y = (value: number) => 100 - ((value - low) * 100) / (high - low);
  const short = interval === "month" ? formatMonthYear : formatMonthDay;
  const ticks = rows.length <= 7
    ? rows.map((_, i) => i)
    : [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * (rows.length - 1)));
  const label = periodLabel(interval);
  const lines = lanes.map((lane) => {
    const points = rows.flatMap((p, i) => {
      const value = price(p, lane, average);
      return value === null ? [] : [{ value, i, p }];
    });
    const first = points[0],
      last = points.at(-1);
    const delta =
      first && last && first.i !== last.i && count(first.p, lane) >= 5 && count(last.p, lane) >= 5
        ? (last.value / first.value - 1) * 100
        : null;
    return { lane, points, first, last, delta };
  });
  const sparse = lines.some(({ lane, points }) => points.some(({ p }) => count(p, lane) < 5));
  const gaps = lines.some(({ points }) => points.some(({ i }, j) => j && points[j - 1].i < i - 1));
  const showData = lines.some((line) => line.points.length);

  return (
    <section className="chart-panel price-series" id={compare ? "comparison-history" : "primary-history"}>
      {paired && (
        <h3>
          {compare ? "Comparison" : "Primary"} ·{" "}
          {[filters.make, filters.model].filter(Boolean).join(" ") || "All makes"}
        </h3>
      )}
      <div className={lanes.length === 3 ? "price-keys three-series" : "price-keys"}>
        {lines.map(({ lane, last, first, delta }) => (
          <div key={lane} className={lane}>
            <span>
              <i />
              {names[lane]}
            </span>
            <strong>{last ? formatCurrency(Math.round(last.value)) : "–"}</strong>
            {delta !== null && (
              <b>
                {delta > 0 ? "+" : ""}
                {formatNumber(Number(delta.toFixed(1)))}%
              </b>
            )}
            <small>
              {last
                ? (delta !== null
                    ? (interval === "month" || first.p.bucket.slice(0, 4) !== last.p.bucket.slice(0, 4)
                        ? label(first.p.bucket)
                        : short(first.p.bucket)) + " – "
                    : "") + label(last.p.bucket)
                : "No prices"}
            </small>
          </div>
        ))}
      </div>
      {showData && (
        <div className="trend-frame">
          <div className="trend-plot" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((t) => (
              <span className="gridline" key={t} style={{ top: t * 25 + "%" }}>
                <span>{formatNumber(Math.round(high - ((high - low) * t) / 4))} €</span>
              </span>
            ))}
            <svg width="100%" height="100%">
              {lines.map(({ lane, points }) => (
                <g className={lane} key={lane}>
                  {points.map(({ value, i, p }, j) => {
                    const prev = points[j - 1];
                    const boundary = prev?.i !== i - 1 || points[j + 1]?.i !== i + 1;
                    return (
                      <g key={i}>
                        {prev && (
                          <line
                            x1={x(prev.i) + "%"}
                            x2={x(i) + "%"}
                            y1={y(prev.value) + "%"}
                            y2={y(value) + "%"}
                            stroke="currentColor"
                            strokeWidth="2.4"
                          />
                        )}
                        {(points.length < 60 || i === index || boundary || count(p, lane) < 5) && (
                          <svg x={x(i) + "%"} y={y(value) + "%"} width="1" height="1" overflow="visible">
                            <g
                              stroke="currentColor"
                              strokeWidth="2"
                              fill={count(p, lane) < 5 ? "var(--panel)" : "currentColor"}
                            >
                              {lane === "first-sold" ? (
                                <path d="M0 -4.5 4.5 0 0 4.5 -4.5 0Z" />
                              ) : lane === "sold" ? (
                                <rect x="-3.5" y="-3.5" width="7" height="7" />
                              ) : (
                                <circle r={i === index ? 5 : 3} />
                              )}
                            </g>
                          </svg>
                        )}
                      </g>
                    );
                  })}
                </g>
              ))}
              <line
                x1={x(index) + "%"}
                x2={x(index) + "%"}
                y1="0"
                y2="100%"
                stroke="var(--muted)"
                opacity="0.5"
              />
            </svg>
            {ticks.map((i) => (
              <span
                className={
                  "tick" + (i && i !== rows.length - 1 && i !== Math.round((rows.length - 1) / 2) ? " extra-tick" : "")
                }
                key={i}
                style={{ left: x(i) + "%" }}
              >
                {short(rows[i].bucket)}
              </span>
            ))}
          </div>
          <input
            type="range"
            min="0"
            max={rows.length - 1}
            value={index}
            aria-label="Inspect price period"
            aria-valuetext={[
              label(row.bucket),
              ...lanes.map((lane) => names[lane] + " " + valueLabel(row, lane, average)),
            ].join(", ")}
            onChange={(event) => setCursor(Number(event.target.value))}
            onPointerMove={(event) => {
              if (event.pointerType !== "mouse") return;
              const box = event.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width));
              setCursor(Math.round(ratio * (rows.length - 1)));
            }}
          />
        </div>
      )}
      {lines.every((line) => line.points.length < 2) && (
        <p>
          At least two complete {availability === "all" ? "observation" : availability} periods with prices are needed
          for a trend.
        </p>
      )}
      {row && (
        <div className="period-readout">
          <strong>
            {interval === "week" && "Week of "}
            {label(row.bucket)}
          </strong>
          {lanes.map((lane) => (
            <span key={lane} className={lane}>
              <i />
              {names[lane]} {valueLabel(row, lane, average)}
            </span>
          ))}
          {(row.includesCurrentRun || row.includesSoldRun) && (
            <Link prefetch={false} href={periodHref(params, series, row, compare)}>
              View period
            </Link>
          )}
        </div>
      )}
      <div className="trend-notes">
        {lines.some((line) => line.delta !== null) && <span>Changes can reflect a different mix of cars.</span>}
        {gaps && <span>Lines interpolate across gaps. Only markers show observations.</span>}
        {sparse && <span>Hollow points have fewer than five prices.</span>}
        {availability !== "current" && <span><Link href="/methodology#sold">Sold listings</Link> show advertised prices. Sale prices are unknown.</span>}
      </div>
      {!!rows.length && <PeriodTable series={series} compare={compare} average={average} params={params} />}
    </section>
  );
}

function periodLabel(interval: Series["appliedFilters"]["interval"]) {
  return interval === "month" ? (bucket: string) => monthLabel.format(new Date(bucket)) : formatDate;
}

function priceLanes(series: Series): Lane[] {
  const { availability } = series.appliedFilters;
  if (availability === "current") return ["asking"];
  const lanes: Lane[] = availability === "all" ? ["asking", "sold"] : ["sold"];
  if (series.marketOverTime.some(p => p.firstSeenSoldPriceSampleSize !== undefined)) lanes.push("first-sold");
  return lanes;
}

function valueLabel(p: Point, lane: Lane, average: boolean) {
  if (lane === "first-sold" && p.includesSoldRun && p.firstSeenSoldPriceSampleSize === null) return "– Baseline";
  const v = price(p, lane, average);
  if (v !== null)
    return (
      formatCurrency(Math.round(v)) +
      " · " +
      formatNumber(count(p, lane)) +
      (count(p, lane) === 1 ? " price" : " prices")
    );
  return (lane === "asking" ? p.includesCurrentRun : p.includesSoldRun) ? "– No prices" : "– No collection";
}

// Moving the chart cursor should not rebuild every historical link.
const PeriodTable = memo(function PeriodTable({
  series,
  params,
  compare,
  average,
}: {
  series: Series;
  params: WebSearchParams;
  compare: boolean;
  average: boolean;
}) {
  const {
    marketOverTime: rows,
    appliedFilters: { interval },
  } = series;
  const label = periodLabel(interval);
  const lanes = priceLanes(series);
  const period = { day: "Day", week: "Week of", month: "Month" }[interval];
  return (
    <details className="period-links">
      <summary>Prices and sample sizes ({rows.length})</summary>
      <div tabIndex={0} role="region" aria-label="Historical prices">
        <table>
          <thead>
            <tr>
              <th>{period}</th>
              {lanes.map((lane) => (
                <th key={lane}>{names[lane]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.bucket}>
                <th scope="row">
                  {p.includesCurrentRun || p.includesSoldRun ? (
                    <Link prefetch={false} href={periodHref(params, series, p, compare)}>
                      {label(p.bucket)}
                    </Link>
                  ) : (
                    label(p.bucket)
                  )}
                </th>
                {lanes.map((lane) => (
                  <td key={lane}>{valueLabel(p, lane, average)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
});
