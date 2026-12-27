import type { ResearchResponse } from "@/lib/api";
import { singleSearchParam, type WebSearchParams } from "./url-filter-navigation";

type YearMileageRow = ResearchResponse["yearMileage"][number];

const MILEAGE_BAND_KM = 25_000;
const MIN_PRICES = 5;
/** A price this far from the reference gets the strongest color. */
const FULL_TONE = 0.4;

/** Relative difference from a reference price, or null when either is missing. */
export function priceDifference(price: number | null | undefined, reference: number | null | undefined) {
  return price && reference && price > 0 && reference > 0 ? price / reference - 1 : null;
}

/** One gauge scale for prices shown together, with room for the cheaper and dearer quarters. */
export function gaugeScale(groups: Array<{ p25: number | null; p75: number | null }>) {
  const low = groups.flatMap(({ p25 }) => p25 ?? []);
  const high = groups.flatMap(({ p75 }) => p75 ?? []);
  return { from: low.length ? Math.min(...low) * 0.75 : 0, to: high.length ? Math.max(...high) * 1.25 : 1 };
}

/** Class and strength for the one price color scale: cheaper to dearer than a reference. */
export function priceTone(difference: number | null) {
  if (difference === null || Math.abs(difference) < 0.02) return {};
  const strength = Math.round(Math.min(1, Math.abs(difference) / FULL_TONE) * 100);
  return {
    className: `tone ${difference < 0 ? "cheaper" : "dearer"}`,
    style: { "--tone-strength": strength } as React.CSSProperties,
  };
}

/**
 * Median price of the same model year and 25,000 km band. Only offered for one model
 * without a price limit: otherwise the median mixes models or is cut by the filter.
 */
export function similarPriceLookup(rows: YearMileageRow[], params: WebSearchParams) {
  const value = (key: string) => singleSearchParam(params[key]);
  if (!value("make") || !value("model") || value("priceMin") || value("priceMax")) return null;
  const medians = new Map(
    rows.filter((row) => row.count >= MIN_PRICES).map((row) => [`${row.year}/${row.mileageFrom}`, row.median]),
  );
  return (year: number | null, mileage: number | null) =>
    year === null || mileage === null
      ? null
      : (medians.get(`${year}/${Math.floor(mileage / MILEAGE_BAND_KM) * MILEAGE_BAND_KM}`) ?? null);
}
