import Link from "next/link";
import type { ResearchResponse } from "@/lib/api";
import { formatNumber, formatPriceBand } from "@/lib/format";
import { priceDifference, priceTone } from "@/lib/price-position";

/** Listings per price band. Every band opens the listings or research inside its limits. */
export function PriceBands({
  bands,
  median,
  hrefFor,
  priceMin = 0,
  priceMax = Infinity,
}: {
  bands: ResearchResponse["priceBands"];
  median: number | null;
  hrefFor: (priceMin: number, priceMax: number | undefined) => string;
  priceMin?: number;
  priceMax?: number;
}) {
  const largest = Math.max(1, ...bands.map((band) => band.count));
  return (
    <div className="distribution-bars">
      {bands.map((band) => {
        const from = Math.max(band.from, priceMin);
        const to = Math.min(band.to ?? Infinity, priceMax + 1);
        const bounded = Number.isFinite(to);
        const tone = priceTone(priceDifference(bounded ? (from + to) / 2 : from, median));
        return (
          <Link prefetch={false} key={band.from} href={hrefFor(from, bounded ? to - 1 : undefined)}>
            <span>{formatPriceBand(from, bounded ? to : null)}</span>
            <span className="distribution-track">
              <span className={tone.className} style={{ ...tone.style, width: `${(band.count / largest) * 100}%` }} />
            </span>
            <strong>{formatNumber(band.count)}</strong>
          </Link>
        );
      })}
      {!bands.length && <p>No priced listings.</p>}
    </div>
  );
}
