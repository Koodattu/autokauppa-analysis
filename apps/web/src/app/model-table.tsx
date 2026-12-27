import Link from "next/link";
import type { ResearchResponse } from "@/lib/api";
import { formatCurrency, formatNumber } from "@/lib/format";
import { gaugeScale, priceDifference } from "@/lib/price-position";
import { MakeLogo } from "./make-logo";
import { PriceDelta } from "./price-delta";
import { GaugeMark, PriceGauge } from "./price-gauge";

/** The most listed models of a group, on one price scale. Each opens its own price research. */
export function ModelTable({
  models,
  median,
  hrefFor,
  heading: Heading = "h2",
}: {
  models: ResearchResponse["models"];
  median: number | null;
  hrefFor: (make: string, model: string) => string;
  heading?: "h2" | "h3";
}) {
  const scale = gaugeScale(models);
  // Inside one make the page already names it.
  const oneMake = new Set(models.map(({ make }) => make)).size === 1;
  return (
    <section className="pane model-prices">
      <div className="pane-head"><Heading>Most listed models</Heading></div>
      {models.length ? (
        <div className="table-scroll" role="region" aria-label="Most listed models" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">Model</th>
                <th scope="col" className="number">Listings</th>
                <th scope="col" className="number"><GaugeMark of="median" />Median</th>
                <th scope="col" className="number">vs all</th>
                <th scope="col" className="spread"><GaugeMark of="range" />Middle 50%</th>
              </tr>
            </thead>
            <tbody>
              {models.map(({ make, model, ...prices }) => (
                <tr key={`${make}-${model}`} className={prices.count < 5 ? "sparse" : undefined}>
                  <td>
                    <Link className="with-mark" prefetch={false} href={hrefFor(make, model)}>
                      {!oneMake && <MakeLogo make={make} />}
                      {oneMake ? model : `${make} ${model}`}
                    </Link>
                  </td>
                  <td className="number">{formatNumber(prices.count)}</td>
                  <td className="number"><strong>{formatCurrency(prices.median)}</strong></td>
                  <td className="number"><PriceDelta value={priceDifference(prices.median, median)} /></td>
                  <td className="spread">
                    <PriceGauge p25={prices.p25} median={prices.median} p75={prices.p75} {...scale}
                      label={`${formatCurrency(prices.p25)} to ${formatCurrency(prices.p75)}`} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>No models with recorded prices.</p>
      )}
    </section>
  );
}
