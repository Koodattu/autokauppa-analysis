"use client";

import { useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import type { PublicListingDetailResponse } from "@/lib/api";
import { formatCompactNumber, formatCurrency, formatDate, formatKm } from "@/lib/format";

type HistoryRow = PublicListingDetailResponse["history"][number];

export function ListingHistoryChart({ history }: { history: HistoryRow[] }) {
  const [showMileage, setShowMileage] = useState(false);
  const chartHistory = history.map((row) => ({
    ...row, time: Date.parse(row.observedAt),
    askingPriceEur: (row.askingPriceEur ?? 0) > 0 ? row.askingPriceEur : null,
    observedSoldPriceEur: (row.observedSoldPriceEur ?? 0) > 0 ? row.observedSoldPriceEur : null,
  }));
  const hasValues = chartHistory.some(
    (row) => row.askingPriceEur !== null || row.observedSoldPriceEur !== null || row.mileageKm !== null,
  );
  if (history.length < 2 || !hasValues) {
    return null;
  }

  const asking = chartHistory.some((row) => row.askingPriceEur !== null);
  const sold = chartHistory.some((row) => row.observedSoldPriceEur !== null);
  const mileage = chartHistory.some((row) => row.mileageKm !== null);
  const distance = showMileage || (!asking && !sold);
  return (
    <div className="history-visual">
      <div className="history-legend" aria-label="History chart legend">
        {!distance && asking && <span><i className="history-line history-asking" aria-hidden="true" /> Asking price</span>}
        {!distance && sold && <span><i className="history-line history-sold" aria-hidden="true" /> Price on sold ad</span>}
        {distance && <span>Mileage</span>}
        {mileage && (asking || sold) && <button className="secondary-button" type="button" onClick={() => setShowMileage(!distance)}>
          {distance ? "Show prices" : "Show mileage"}
        </button>}
      </div>
      <div className="history-chart" aria-label={distance ? "Mileage by observation date" : "Prices by observation date"}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={chartHistory}
            margin={{ top: 8, right: 8, bottom: 4, left: 8 }}
            title="Listing history"
            desc={distance ? "Recorded mileage" : "Prices shown in the listing"}
          >
          <CartesianGrid stroke="var(--public-chart-grid)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="time" type="number" scale="time" domain={["dataMin", "dataMax"]}
            tickFormatter={formatDate}
            axisLine={false}
            tickLine={false}
            minTickGap={28}
            tick={{ fill: "var(--public-chart-axis)", fontSize: 13 }}
          />
          <YAxis
            domain={["auto", "auto"]}
            tickFormatter={distance ? formatCompactKm : formatCurrency}
            allowDecimals={false}
            axisLine={false}
            tickLine={false}
            width={88}
            tick={{ fill: "var(--public-chart-axis)", fontSize: 13 }}
          />
          <Tooltip content={(props) => <HistoryTooltip {...props} />} />
          {!distance && <Line
            type="stepAfter"
            dataKey="askingPriceEur"
            name="Asking price"
            stroke="var(--public-chart-asking)"
            strokeWidth={2.5}
            dot={{ r: 3, fill: "var(--background)", stroke: "var(--public-chart-asking)", strokeWidth: 2 }}
            connectNulls={false}
            isAnimationActive={false}
          />}
          {!distance && <Line
            type="stepAfter"
            dataKey="observedSoldPriceEur"
            name="Observed-sold listing price"
            stroke="var(--public-chart-sold)"
            strokeWidth={2.5}
            strokeDasharray="6 4"
            dot={{ r: 3, fill: "var(--public-chart-sold)", stroke: "var(--public-chart-sold)", strokeWidth: 1 }}
            connectNulls={false}
            isAnimationActive={false}
          />}
          {distance && <Line
            type="linear"
            dataKey="mileageKm"
            name="Mileage"
            stroke="var(--public-chart-history)"
            strokeWidth={1.8}
            strokeDasharray="2 4"
            dot={{ r: 3 }}
            connectNulls={false}
            isAnimationActive={false}
          />}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function HistoryTooltip({ active, payload, label }: TooltipContentProps) {
  if (!active || !payload?.length) {
    return null;
  }
  const row = (payload[0]?.payload ?? {}) as HistoryRow;
  return (
    <div className="chart-tooltip">
      <strong>Observed {formatDate(Number(label))}</strong>
      {payload
        .filter((entry) => entry.value !== null && entry.value !== undefined)
        .map((entry) => (
          <div key={String(entry.dataKey)}>
            <span>
              <i style={{ background: entry.color }} /> {entry.name}
            </span>
            <b>
              {entry.dataKey === "mileageKm"
                ? formatKm(Number(entry.value))
                : formatCurrency(Number(entry.value))}
            </b>
          </div>
        ))}
      {row.sourceUpdatedDate ? <p>Updated on source: {formatDate(row.sourceUpdatedDate)}</p> : null}
    </div>
  );
}

function formatCompactKm(value: number) {
  return `${formatCompactNumber(value)} km`;
}
