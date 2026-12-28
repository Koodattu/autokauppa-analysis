import Link from "next/link";
import type { ResearchResponse } from "@/lib/api";
import { formatCurrency, formatEngineSize, formatKm, formatNumber } from "@/lib/format";
import { gaugeScale, priceDifference } from "@/lib/price-position";
import { researchHref } from "@/lib/research-navigation";
import type { WebSearchParams } from "@/lib/url-filter-navigation";
import { GaugeMark, PriceGauge } from "../price-gauge";
import { PriceDelta } from "../price-delta";
import { Icon, type IconName } from "../ui-icon";

const ROWS_PER_GROUP = 6;

/** Fuel and transmission labels are ours, body styles are Nettiauto's. */
const ICONS: Record<string, IconName> = {
  Petrol: "pump",
  "E85/petrol": "pump",
  Diesel: "drop",
  Electric: "bolt",
  Gas: "gas",
  "Hybrid (petrol/electric)": "plug",
  "Hybrid (diesel/electric)": "plug",
  "Hybrid (gas/electric)": "plug",
  Hybrid: "plug",
  Automatic: "automatic",
  Manual: "manual",
  Farmari: "wagon",
  "Maastoauto suv": "suv",
  Viistoperä: "hatchback",
  Sedan: "sedan",
  "Tila-auto": "mpv",
  Coupe: "coupe",
  Avoauto: "convertible",
  Avolava: "pickup",
  "Jatko-ohjaamo": "pickup",
};

// Van bodies are named only by length and height, such as "Pitkä - matala".
const featureIcon = (label: string) => ICONS[label] ?? (/^(Lyhyt|Puolipitkä|Pitkä) - /.test(label) ? "van" : null);

const bySize = (a: { label: string }, b: { label: string }) => Number(a.label) - Number(b.label);

/** Fuel, transmission, body style and one model's engine sizes in one table, on one price scale. */
export function FeatureTable({
  data,
  params,
  heading: Heading = "h2",
}: {
  data: Pick<ResearchResponse, "summary" | "fuels" | "transmissions" | "bodies" | "engines">;
  params: WebSearchParams;
  heading?: "h2" | "h3";
}) {
  const groups = [
    { title: "Fuel", rows: data.fuels, filter: (label: string) => ({ fuelType: label }) },
    // Sizes only compare like with like inside one model.
    ...(params.model ? [{
      title: "Engine size", nameOf: (label: string) => formatEngineSize(Number(label)), rows: data.engines.slice(0, ROWS_PER_GROUP).sort(bySize),
      filter: (label: string) => ({ engineSizeMin: label, engineSizeMax: label }),
    }] : []),
    { title: "Transmission", rows: data.transmissions, filter: (label: string) => ({ transmission: label }) },
    { title: "Body style", rows: data.bodies, filter: (label: string) => ({ bodyType: label }) },
  ].map((group) => ({ nameOf: (label: string) => label, ...group, rows: group.rows.slice(0, ROWS_PER_GROUP) }));
  const scale = gaugeScale(groups.flatMap(({ rows }) => rows));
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
          {groups.map(({ title, nameOf, rows, filter }) => rows.length > 0 && (
            <tbody key={title}>
              <tr className="group-row"><th scope="rowgroup" colSpan={7}>{title}</th></tr>
              {rows.map((row) => {
                const icon = featureIcon(row.label);
                return <tr key={row.label} className={row.count < 5 ? "sparse" : undefined}>
                  <td>
                    <Link className="with-mark" prefetch={false} href={researchHref(params, filter(row.label))}>
                      <span className="feature-icon">{icon && <Icon name={icon} />}</span>
                      {nameOf(row.label)}
                    </Link>
                  </td>
                  <td className="number"><strong>{formatCurrency(row.median)}</strong></td>
                  <td className="number"><PriceDelta value={priceDifference(row.median, data.summary.median)} /></td>
                  <td className="spread">
                    <PriceGauge p25={row.p25} median={row.median} p75={row.p75} {...scale}
                      label={`${formatCurrency(row.p25)} to ${formatCurrency(row.p75)}`} />
                  </td>
                  <td className="number">{formatNumber(row.count)}</td>
                  <td className="number wide-only">{formatKm(row.medianMileage)}</td>
                  <td className="number wide-only">{row.medianYear ?? "–"}</td>
                </tr>;
              })}
            </tbody>
          ))}
        </table>
      </div>
    </section>
  );
}
