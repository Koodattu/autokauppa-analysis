"use client";

import Link from "next/link";
import { memo, useState, type CSSProperties, type ReactNode } from "react";
import type { AnalyticsTimeSeriesResponse } from "@/lib/api";
import { formatCurrency, formatDate, formatMonthDay, formatMonthYear, formatNumber } from "@/lib/format";
import { fromDay, periodEnd, priceOnDay, toDay } from "@/lib/price-history";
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
  const last = periodEnd(point.bucket, interval);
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
  collectedTo = null,
  overview = false,
}: {
  primary: Series;
  comparison: Series | null;
  params: WebSearchParams;
  /** Latest collection, so an unfinished period ends there and not in the future. */
  collectedTo?: string | null;
  overview?: boolean;
}) {
  const groups = comparison ? [primary, comparison] : [primary];
  const hasMeans = groups.every((group) =>
    group.marketOverTime.every(
      (p) => p.averageAskingPriceEur !== undefined && p.averageObservedSoldPriceEur !== undefined,
    ),
  );
  const [stat, setStat] = useState("Median");
  const average = hasMeans && stat === "Average";
  const [low, high] = extent(groups, average);
  const statistic = hasMeans && (
    <div className="switcher" role="group" aria-label="Price statistic">
      {["Median", "Average"].map((label) => (
        <button key={label} type="button" aria-pressed={stat === label} onClick={() => setStat(label)}>
          {label}
        </button>
      ))}
    </div>
  );
  return (
    <section id="research-trend" className={comparison ? "trend paired" : "trend"} aria-label="Price history">
      {groups.map((series, index) => (
        <PriceSeries
          key={JSON.stringify(series.appliedFilters) + index}
          title={comparison
            ? `${index ? "Comparison" : "Primary"} · ${[series.appliedFilters.make, series.appliedFilters.model].filter(Boolean).join(" ") || "All makes"}`
            : overview ? "Monthly prices" : "Price history"}
          controls={statistic}
          series={series}
          compare={index === 1}
          params={params}
          collectedTo={collectedTo}
          average={average}
          low={low}
          high={high}
        />
      ))}
    </section>
  );
}

function PriceSeries({
  title,
  controls,
  series,
  compare,
  params,
  collectedTo,
  average,
  low,
  high,
}: {
  title: string;
  controls: ReactNode;
  series: Series;
  compare: boolean;
  params: WebSearchParams;
  collectedTo: string | null;
  average: boolean;
  low: number;
  high: number;
}) {
  const { marketOverTime: rows, appliedFilters: filters } = series;
  const { interval, availability } = filters;
  const [cursor, setCursor] = useState<{ day: number; top: number } | null>(null);
  const lanes = priceLanes(series);
  // A period's price comes from its last collection, so its point sits at the end of the period.
  const latest = [collectedTo?.slice(0, 10), filters.to].filter((date) => date !== undefined).sort()[0];
  const days = rows.map((p) => {
    const end = periodEnd(p.bucket, interval);
    return toDay(latest && latest < end ? (latest > p.bucket ? latest : p.bucket) : end);
  });
  const start = days[0] ?? 0;
  const length = (days.at(-1) ?? 0) - start;
  const x = (day: number) => (length ? ((day - start) * 100) / length : 50);
  const y = (value: number) => 100 - ((value - low) * 100) / (high - low);
  const short = interval === "month" ? formatMonthYear : formatMonthDay;
  const ticks = rows.length <= 7
    ? rows.map((_, i) => i)
    : [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * (rows.length - 1)));
  const label = periodLabel(interval);
  const lines = lanes.map((lane) => {
    const points = rows.flatMap((p, i) => {
      const value = price(p, lane, average);
      return value === null ? [] : [{ value, i, p, day: days[i] }];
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
  const recorded = days.filter((_, i) => lines.some((line) => line.points.some((point) => point.i === i)));
  const day = cursor?.day ?? start + length;
  const period = rows[days.indexOf(day)];
  const dayTitle = period ? (interval === "week" ? "Week of " : "") + label(period.bucket) : formatDate(fromDay(day));
  const readings = lines.flatMap(({ lane, points }) => {
    const reading = priceOnDay(points, day);
    return reading
      ? [{ lane, value: reading.value, note: reading.estimated ? "estimate" : priceCount(count(period, lane)) }]
      : [];
  });
  const onlyEstimates = readings.every(({ note }) => note === "estimate");

  function moveTo(ratio: number, top: number) {
    // Close to a recorded price, show that price and not the estimate for the day beside it.
    const near = recorded.find((d) => Math.abs(x(d) - ratio * 100) < 1.2);
    setCursor({ day: near ?? start + Math.round(ratio * length), top });
  }

  return (
    <section className="pane chart-panel price-series" id={compare ? "comparison-history" : "primary-history"}>
      <div className="pane-head">
        <h2>{title}</h2>
        {controls}
      </div>
      {showData && (
        <div className="price-keys">
          {lines.map(({ lane, first, last, delta }) => {
            const name = <><i />{names[lane]}</>;
            return (
              <div key={lane} className={lane}>
                <span>{lane === "asking" ? name : <Link href="/methodology#sold" prefetch={false}>{name}</Link>}
                {delta !== null && (
                  <b>
                    {delta > 0 ? "+" : ""}
                    {formatNumber(Number(delta.toFixed(1)))}% since{" "}
                    {interval === "month" ? formatMonthYear(first.p.bucket) : formatMonthDay(first.p.bucket)}
                  </b>
                )}</span>
                <strong>{last ? formatCurrency(Math.round(last.value)) : "No prices"}</strong>
                {last && <small>{priceCount(count(last.p, lane))}</small>}
              </div>
            );
          })}
        </div>
      )}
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
                  {points.map(({ value, i, p, day }, j) => {
                    const prev = points[j - 1];
                    const boundary = prev?.i !== i - 1 || points[j + 1]?.i !== i + 1;
                    return (
                      <g key={i}>
                        {prev && (
                          <line
                            x1={x(prev.day) + "%"}
                            x2={x(day) + "%"}
                            y1={y(prev.value) + "%"}
                            y2={y(value) + "%"}
                            stroke="currentColor"
                            strokeWidth="2.5"
                          />
                        )}
                        {(points.length < 60 || boundary || count(p, lane) < 5) && (
                          <svg x={x(day) + "%"} y={y(value) + "%"} width="1" height="1" overflow="visible">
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
                                <circle r={3} />
                              )}
                            </g>
                          </svg>
                        )}
                      </g>
                    );
                  })}
                </g>
              ))}
              {cursor && (
                <>
                  <line x1={x(day) + "%"} x2={x(day) + "%"} y1="0" y2="100%" stroke="var(--muted)" />
                  {readings.map(({ lane, value }) => (
                    <circle
                      key={lane}
                      className={lane}
                      cx={x(day) + "%"}
                      cy={y(value) + "%"}
                      r="5"
                      fill="currentColor"
                      stroke="var(--panel)"
                      strokeWidth="2"
                    />
                  ))}
                </>
              )}
            </svg>
            {ticks.map((i) => (
              <span
                className={
                  "tick" + (i && i !== rows.length - 1 && i !== Math.round((rows.length - 1) / 2) ? " extra-tick" : "")
                }
                key={i}
                style={{ left: x(days[i]) + "%" }}
              >
                {short(rows[i].bucket)}
              </span>
            ))}
            {cursor && (
              <div
                className={x(day) > 50 ? "chart-tip before" : "chart-tip"}
                style={{ "--x": `${x(day)}%`, "--y": `${cursor.top}%` } as CSSProperties}
              >
                <b>{dayTitle}{onlyEstimates && readings.length > 0 && <small>estimate</small>}</b>
                {readings.map(({ lane, value, note }) => (
                  <span key={lane} className={lane}>
                    <i />
                    {names[lane]}
                    <strong>{formatCurrency(Math.round(value))}</strong>
                    {!onlyEstimates && <small>{note}</small>}
                  </span>
                ))}
                {!readings.length && <small>No prices</small>}
              </div>
            )}
          </div>
          <input
            type="range"
            min="0"
            max={length}
            value={day - start}
            aria-label="Prices by day"
            aria-valuetext={[
              dayTitle,
              ...readings.map(({ lane, value, note }) => `${names[lane]} ${formatCurrency(Math.round(value))}, ${note}`),
            ].join(", ")}
            onChange={(event) => setCursor({ day: start + Number(event.target.value), top: 30 })}
            onKeyDown={(event) => {
              // Arrow keys step between recorded prices. Page Up and Page Down still move by days.
              const forward = event.key === "ArrowRight" || event.key === "ArrowUp";
              if (!forward && event.key !== "ArrowLeft" && event.key !== "ArrowDown") return;
              event.preventDefault();
              const next = forward ? recorded.find((d) => d > day) : recorded.findLast((d) => d < day);
              setCursor({ day: next ?? day, top: 30 });
            }}
            onBlur={() => setCursor(null)}
            onPointerLeave={(event) => event.pointerType === "mouse" && setCursor(null)}
            onPointerMove={(event) => {
              if (event.pointerType !== "mouse") return;
              const box = event.currentTarget.getBoundingClientRect();
              const share = (value: number) => Math.max(0, Math.min(1, value));
              moveTo(share((event.clientX - box.left) / box.width), share((event.clientY - box.top) / box.height) * 100);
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
      {(gaps || sparse) && (
        <p className="trend-notes">
          {gaps && <span>Lines interpolate across gaps.</span>} {sparse && <span>Hollow points have fewer than five prices.</span>}
        </p>
      )}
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

const priceCount = (size: number) => `${formatNumber(size)} ${size === 1 ? "price" : "prices"}`;

function valueLabel(p: Point, lane: Lane, average: boolean) {
  if (lane === "first-sold" && p.includesSoldRun && p.firstSeenSoldPriceSampleSize === null) return "– Baseline";
  const v = price(p, lane, average);
  if (v !== null) return `${formatCurrency(Math.round(v))} · ${priceCount(count(p, lane))}`;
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
