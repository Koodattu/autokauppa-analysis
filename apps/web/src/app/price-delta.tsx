import { formatNumber } from "@/lib/format";
import { priceTone } from "@/lib/price-position";

/** Signed difference from a reference price on the shared cheaper-to-dearer scale. */
export function PriceDelta({ value }: { value: number | null }) {
  if (value === null) return <span className="muted">–</span>;
  const percent = Math.round(value * 100);
  const tone = priceTone(value);
  return (
    <span className={`price-delta ${tone.className ?? ""}`} style={tone.style}>
      {percent > 0 ? "+" : percent < 0 ? "−" : ""}{formatNumber(Math.abs(percent))}%
    </span>
  );
}
