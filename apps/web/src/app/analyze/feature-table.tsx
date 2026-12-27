import Link from "next/link";
import type { ResearchResponse } from "@/lib/api";
import { formatCurrency, formatKm, formatNumber } from "@/lib/format";
import { gaugeScale, priceDifference } from "@/lib/price-position";
import { researchHref } from "@/lib/research-navigation";
import type { WebSearchParams } from "@/lib/url-filter-navigation";
import { GaugeMark, PriceGauge } from "../price-gauge";
import { PriceDelta } from "../price-delta";

const ROWS_PER_GROUP = 6;

/** Fuel, transmission and body style in one table, on one price scale. */
export function FeatureTable({
  data,
  params,
  heading: Heading = "h2",
}: {
  data: Pick<ResearchResponse, "summary" | "fuels" | "transmissions" | "bodies">;
  params: WebSearchParams;
  heading?: "h2" | "h3";
}) {
  const groups = ([
    ["Fuel", "fuelType", data.fuels],
    ["Transmission", "transmission", data.transmissions],
    ["Body style", "bodyType", data.bodies],
  ] as const).map(([title, key, rows]) => [title, key, rows.slice(0, ROWS_PER_GROUP)] as const);
  const scale = gaugeScale(groups.flatMap(([, , rows]) => rows));
  return (
    <section className="pane feature-prices">
      <div className="pane-head"><Heading>Price by feature</Heading></div>
      <div className="table-scroll" role="region" aria-label="Prices by feature" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">Feature</th>
              <th scope="col" className="number"><GaugeMark of="median" />Median</th>
              <th scope="col" className="number">vs all</th>
              <th scope="col" className="spread"><GaugeMark of="range" />Middle 50%</th>
              <th scope="col" className="number">Listings</th>
              <th scope="col" className="number wide-only">Mileage</th>
              <th scope="col" className="number wide-only">Year</th>
            </tr>
          </thead>
          {groups.map(([title, key, rows]) => rows.length > 0 && (
            <tbody key={key}>
              <tr className="group-row"><th scope="rowgroup" colSpan={7}>{title}</th></tr>
              {rows.map((row) => (
                <tr key={row.label} className={row.count < 5 ? "sparse" : undefined}>
                  <td><Link prefetch={false} href={researchHref(params, { [key]: row.label })}>{row.label}</Link></td>
                  <td className="number"><strong>{formatCurrency(row.median)}</strong></td>
                  <td className="number"><PriceDelta value={priceDifference(row.median, data.summary.median)} /></td>
                  <td className="spread">
                    <PriceGauge p25={row.p25} median={row.median} p75={row.p75} {...scale}
                      label={`${formatCurrency(row.p25)} to ${formatCurrency(row.p75)}`} />
                  </td>
                  <td className="number">{formatNumber(row.count)}</td>
                  <td className="number wide-only">{formatKm(row.medianMileage)}</td>
                  <td className="number wide-only">{row.medianYear ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </section>
  );
}
