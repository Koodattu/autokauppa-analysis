import { describe, expect, it } from "vitest";
import { fromDay, periodEnd, priceOnDay, toDay } from "./price-history";

const points = [
  { day: toDay("2026-10-31"), value: 10_000 },
  { day: toDay("2026-11-30"), value: 13_000 },
];

describe("price on a day", () => {
  it("returns the recorded price on a recorded day", () => {
    expect(priceOnDay(points, toDay("2026-10-31"))).toEqual({ value: 10_000, estimated: false });
    expect(priceOnDay(points, toDay("2026-11-30"))).toEqual({ value: 13_000, estimated: false });
  });

  it("estimates the days between two recorded prices", () => {
    expect(priceOnDay(points, toDay("2026-11-10"))).toEqual({ value: 11_000, estimated: true });
  });

  it("does not guess outside the recorded range", () => {
    expect(priceOnDay(points, toDay("2026-10-30"))).toBeNull();
    expect(priceOnDay(points, toDay("2026-12-01"))).toBeNull();
    expect(priceOnDay([], toDay("2026-12-01"))).toBeNull();
  });
});

it("ends each period on its last day", () => {
  expect(periodEnd("2026-02-01", "month")).toBe("2026-02-28");
  expect(periodEnd("2026-12-28", "week")).toBe("2027-01-03");
  expect(periodEnd("2026-12-28", "day")).toBe("2026-12-28");
  expect(fromDay(toDay("2026-12-28"))).toBe("2026-12-28");
});
