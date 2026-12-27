import { describe, expect, it } from "vitest";
import { gaugeScale, priceDifference, priceTone, similarPriceLookup, toneScale } from "./price-position";

const row = (year: number, mileageFrom: number, count: number, median: number | null) => ({ year, mileageFrom, count, median, p25: null, p75: null });

describe("price position", () => {
  it("has no difference without two usable prices", () => {
    expect(priceDifference(9000, 10000)).toBeCloseTo(-0.1);
    expect(priceDifference(null, 10000)).toBeNull();
    expect(priceDifference(9000, 0)).toBeNull();
  });

  it("colors by direction, stays neutral near the reference and stops at full strength", () => {
    expect(priceTone(null)).toEqual({});
    expect(priceTone(0.019)).toEqual({});
    expect(priceTone(-0.2)).toEqual({ className: "tone cheaper", style: { "--tone-strength": 50 } });
    expect(priceTone(2)).toEqual({ className: "tone dearer", style: { "--tone-strength": 100 } });
  });

  it("widens the color scale with the prices and treats twice and half the reference alike", () => {
    const wide = toneScale([20_000, 10_000, 40_000, 2_000], 20_000);
    expect(wide(10_000).style).toEqual(wide(40_000).style);
    expect(wide(10_000).style).toEqual({ "--tone-strength": 56 });
    expect(wide(2_000)).toEqual({ className: "tone cheaper", style: { "--tone-strength": 100 } });
    // Prices close together keep the normal scale.
    expect(toneScale([19_000, 21_000], 20_000)(16_000)).toEqual(priceTone(-0.2));
    expect(wide(null)).toEqual({});
  });

  it("puts every group inside one gauge scale", () => {
    expect(gaugeScale([{ p25: 8000, p75: 12000 }, { p25: 10000, p75: 20000 }, { p25: null, p75: null }])).toEqual({ from: 6000, to: 25000 });
  });

  it("looks up the median of the same year and mileage band with enough prices", () => {
    const rows = [row(2018, 100_000, 5, 16000), row(2018, 125_000, 4, 15000)];
    const similar = similarPriceLookup(rows, { make: "Honda", model: "Civic" })!;
    expect(similar(2018, 100_000)).toBe(16000);
    expect(similar(2018, 124_999)).toBe(16000);
    expect(similar(2018, 125_000)).toBeNull();
    expect(similar(2017, 100_000)).toBeNull();
    expect(similar(null, 100_000)).toBeNull();
  });

  it("offers no reference for mixed models or prices cut by a limit", () => {
    expect(similarPriceLookup([], { make: "Honda" })).toBeNull();
    expect(similarPriceLookup([], { make: "Honda", model: "Civic", priceMax: "15000" })).toBeNull();
  });
});
