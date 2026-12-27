type PriceGaugeProps = {
  p25: number | null;
  median: number | null;
  p75: number | null;
  /** One car's price, drawn as a dot. */
  price?: number;
  from?: number;
  to: number;
  /** Needed only when the same values are not written next to the gauge. */
  label?: string;
};

/** The one way a price spread is drawn: cheaper quarter, middle 50%, dearer quarter, a tick at the median, a dot for one car. */
export function PriceGauge({ p25, median, p75, price, from = 0, to, label }: PriceGaugeProps) {
  const share = (value: number) => Math.max(0, Math.min(100, ((value - from) / Math.max(1, to - from)) * 100));
  return (
    <span className="price-gauge" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {p25 !== null && p75 !== null && (
        <>
          <i className="gauge-cheaper" style={{ width: `${share(p25)}%` }} />
          <i className="gauge-range" style={{ left: `${share(p25)}%`, width: `${share(p75) - share(p25)}%` }} />
          <i className="gauge-dearer" style={{ left: `${share(p75)}%` }} />
        </>
      )}
      {median !== null && <i className="gauge-median" style={{ left: `${share(median)}%` }} />}
      {price !== undefined && <i className="gauge-car" style={{ left: `${share(price)}%` }} />}
    </span>
  );
}

/** Key symbol placed beside the label or value it explains. */
export function GaugeMark({ of }: { of: "range" | "median" | "car" }) {
  return <i className={`gauge-mark gauge-${of}`} aria-hidden="true" />;
}

/** Key for the one price color scale. */
export function ToneKey() {
  return <span className="tone-key"><i aria-hidden="true" />Cheaper <b>Median</b> Dearer</span>;
}
