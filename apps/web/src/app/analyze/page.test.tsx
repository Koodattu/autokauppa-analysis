// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listingSearchUrlFilter, type MarketOverTimePoint, type ResearchResponse } from "@nettiauto/schemas";
import AnalysisPage from "./page";
import { ApiError } from "@/lib/api";

const api = vi.hoisted(() => ({ series: vi.fn(), research: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/server-api", async () => ({
  ApiError: (await import("@/lib/api")).ApiError,
  getAnalyticsTimeSeries: api.series,
  getPriceResearch: api.research,
  getFilterMetadata: async () => ({ makes: ["Toyota", "Tesla"], models: [], yearRange: { min: 2010, max: 2026 }, sellerTypes: [], fuelTypes: [], transmissions: [], availability: ["current", "sold", "all"] }),
}));

function point(bucket: string, price: number | null): MarketOverTimePoint {
  return { bucket, listingCount: 6, activeCount: 6, soldCount: null, newListingCount: 0,
    includesCurrentRun: true, includesSoldRun: false, medianAskingPriceEur: price,
    medianObservedSoldPriceEur: null, sampleSize: price === null ? 0 : 6,
    askingPriceSampleSize: price === null ? 0 : 6, observedSoldPriceSampleSize: 0 };
}

const research: ResearchResponse = {
  mode: "historical", observedFrom: "2026-09-01", observedTo: "2026-09-30", historyFrom: null, historyTo: null,
  coverage: { lastRelevantCrawlAt: "2026-09-30", sampleSize: 6, includesCurrent: true, includesSold: false, dataSource: "search_result_data", completeness: "complete" },
  summary: { count: 6, median: 20000, p25: 18000, p75: 22000, medianMileage: null, medianYear: null },
  fields: { mileage: 0, year: 0, fuel: 0, transmission: 0, body: 0 },
  priceBands: [], yearMileage: [], fuels: [], transmissions: [], bodies: [], models: [], points: [],
  evidencePage: 1, evidencePages: 1, evidence: [],
};

beforeEach(() => {
  api.series.mockReset(); api.research.mockReset();
  api.research.mockResolvedValue(research);
  api.series.mockImplementation(async (query: string) => {
    const parsed = listingSearchUrlFilter.parse(new URLSearchParams(query));
    if (!parsed.ok) throw new Error("Invalid test filters");
    return { appliedFilters: parsed.query, marketOverTime: parsed.query.make === "Tesla"
      ? [point("2026-10-01", 30000), point("2026-10-02", 29000)]
      : [point("2026-08-31", 20000), point("2026-09-07", null), point("2026-09-14", 19000)] };
  });
});

describe("research history journey", () => {
  it("opens the market with both series and preserves a missing week in the table and graph", async () => {
    api.series.mockResolvedValueOnce({ appliedFilters: { availability: "all", interval: "week" },
      marketOverTime: [point("2026-09-07", 10000), point("2026-09-14", null), point("2026-09-21", 11000)] });
    const container = document.createElement("div");
    container.innerHTML = renderToStaticMarkup(await AnalysisPage({ searchParams: Promise.resolve({}) }));
    expect(container.querySelector<HTMLSelectElement>('[name="availability"]')!.value).toBe("all");
    expect(container.querySelector(".trend-notes")?.textContent).toContain("Lines interpolate across gaps");
    const line = container.querySelector(".trend-plot .asking line")!;
    expect(line.getAttribute("x1")).toBe("0%");
    expect(line.getAttribute("x2")).toBe("100%");
    expect(line.hasAttribute("stroke-dasharray")).toBe(false);
    expect(container.querySelectorAll(".trend-plot .asking circle")).toHaveLength(2);
    expect(container.querySelectorAll(".period-links tbody tr")[1].textContent).toContain("No prices");
    expect(container.querySelectorAll(".period-links tbody tr")).toHaveLength(3);
    expect(container.querySelector(".price-keys")?.textContent).toContain("+10%");
    expect(container.textContent).toContain("Sale prices are unknown");
  });

  it("separates first sold detections from the archive and identifies the starting collection", async () => {
    const archive = {
      ...point("2026-09-07", 10000), includesSoldRun: true, observedSoldPriceSampleSize: 24,
      medianObservedSoldPriceEur: 9600, firstSeenSoldPriceSampleSize: null, medianFirstSeenSoldPriceEur: null,
    };
    api.series.mockResolvedValueOnce({ appliedFilters: { availability: "all", interval: "week" },
      marketOverTime: [archive, { ...archive, bucket: "2026-09-14", firstSeenSoldPriceSampleSize: 3, medianFirstSeenSoldPriceEur: 7200 }] });
    const container = document.createElement("div");
    container.innerHTML = renderToStaticMarkup(await AnalysisPage({ searchParams: Promise.resolve({}) }));
    const rows = container.querySelectorAll(".period-links tbody tr");
    expect(rows[0].lastElementChild?.textContent).toContain("Baseline");
    expect(rows[1].children[2].textContent).toBe("9\u00a0600 € · 24 prices");
    expect(rows[1].children[3].textContent).toBe("7\u00a0200 € · 3 prices");
    expect(container.querySelector(".price-keys .first-sold")?.textContent).toContain("First seen sold");
    expect(container.querySelector(".price-keys .first-sold b")).toBeNull();
    expect(container.querySelectorAll(".trend-plot .first-sold path")).toHaveLength(1);
  });

  it("compares asking prices separately and suppresses a sparse sold comparison", async () => {
    for (const askingMedian of [20000, 21000]) {
      api.research.mockResolvedValueOnce({ ...research, summary: {
        ...research.summary, askingMedian, askingCount: 6, soldMedian: askingMedian - 500, soldCount: 3,
      } });
    }
    const container = document.createElement("div");
    container.innerHTML = renderToStaticMarkup(await AnalysisPage({ searchParams: Promise.resolve({
      availability: "all", comparing: "1", compareAvailability: "all", compareMake: "Toyota",
    }) }));
    const result = container.querySelector(".comparison-section")!.textContent;
    expect(result).toContain("Asking median");
    expect(result).toContain("5%) higher");
    expect(result).not.toContain("Marked sold median");
  });

  it("loads identical groups only once while rendering both sides", async () => {
    const params = { make: "Toyota", comparing: "1", compareMake: "Toyota", compareAvailability: "current" };
    const html = renderToStaticMarkup(await AnalysisPage({ searchParams: Promise.resolve(params) }));
    expect(html).toContain("Comparison group");
    expect(api.series).toHaveBeenCalledTimes(1);
    expect(api.research).toHaveBeenCalledTimes(1);
  });

  it("shows both groups' actual historical values and drills into the edited group without losing the other", async () => {
    const params = { make: "Toyota", from: "2026-09-01", to: "2026-09-30", page: "2", comparing: "1",
      compareMake: "Tesla", compareFrom: "2026-10-01", compareTo: "2026-10-02", compareInterval: "day", comparePage: "3" };
    const container = document.createElement("div");
    container.innerHTML = renderToStaticMarkup(await AnalysisPage({ searchParams: Promise.resolve(params) }));
    const histories = container.querySelectorAll("#research-trend .chart-panel");
    const factors = container.querySelector("#research-exploration")!;
    expect(factors.querySelector("h2")?.textContent).toContain("primary group");
    expect(factors.querySelector(".research-scope")?.textContent).toContain("Make: Toyota");
    expect(factors.querySelector(".research-scope")?.textContent).toContain("Observed to: 2026-09-30");
    expect(histories).toHaveLength(2);
    expect(histories[0].textContent).toContain("20\u00a0000 €");
    expect(histories[1].textContent).toContain("30\u00a0000 €");
    expect(histories[1].textContent).toContain("29\u00a0000 €");
    expect(histories[1].textContent).toContain("Tesla");
    const periodLink = container.querySelector<HTMLAnchorElement>('#comparison-history .period-links a')!;
    expect(periodLink).not.toBeNull();
    const period = new URL(periodLink.href);
    expect(Object.fromEntries(period.searchParams)).toMatchObject({
      make: "Toyota", from: "2026-09-01", to: "2026-09-30", page: "2",
      compareMake: "Tesla", compareFrom: "2026-10-01", compareTo: "2026-10-01", compareInterval: "day",
    });
    expect(period.searchParams.has("comparePage")).toBe(false);
    expect(period.hash).toBe("#comparison-research");
    expect(api.series).toHaveBeenCalledTimes(2);
    const comparedRequest = new URLSearchParams(api.series.mock.calls[1][0]);
    expect(comparedRequest.get("make")).toBe("Tesla");
    expect(comparedRequest.get("interval")).toBe("day");
    expect(comparedRequest.get("from")).toBe("2026-10-01");
  });

  it("keeps latest listing links in scope and flags small samples and unconfirmed coverage", async () => {
    api.research.mockResolvedValueOnce({ ...research, mode: "current",
      coverage: { ...research.coverage, completeness: "unknown" } });
    api.series.mockResolvedValueOnce({ appliedFilters: { availability: "current", interval: "week" },
      marketOverTime: [{ ...point("2026-09-07", 10000), askingPriceSampleSize: 2 }, point("2026-09-14", 12000)] });
    const container = document.createElement("div");
    container.innerHTML = renderToStaticMarkup(await AnalysisPage({ searchParams: Promise.resolve({ make: "Toyota", page: "3" }) }));
    const browse = container.querySelector<HTMLAnchorElement>(".research-links a")!;
    expect(new URL(browse.href).searchParams.get("make")).toBe("Toyota");
    expect(new URL(browse.href).searchParams.has("page")).toBe(false);
    expect(container.textContent).toContain("fewer than five prices");
    expect(container.textContent).toContain("only part of the market");
  });

  it("keeps the working group visible when the other has no price history", async () => {
    api.series.mockImplementationOnce(async () => ({ appliedFilters: { availability: "current", interval: "week" }, marketOverTime: [] }));
    const container = document.createElement("div");
    container.innerHTML = renderToStaticMarkup(await AnalysisPage({ searchParams: Promise.resolve({ make: "Toyota", comparing: "1", compareMake: "Tesla" }) }));
    expect(container.querySelector("#primary-history")?.textContent).toContain("At least two complete current periods");
    expect(container.querySelector("#comparison-history")?.textContent).toContain("29\u00a0000 €");
    expect(container.querySelector("#comparison-history table")?.querySelectorAll("tbody tr")).toHaveLength(2);
  });

  it("does not request a second history when no comparison is selected", async () => {
    const container = document.createElement("div");
    container.innerHTML = renderToStaticMarkup(await AnalysisPage({ searchParams: Promise.resolve({ make: "Toyota" }) }));
    expect(api.series).toHaveBeenCalledTimes(1);
    expect(container.querySelectorAll("#research-trend .chart-panel")).toHaveLength(1);
    const values = [...container.querySelectorAll("#research-trend tbody tr")].map((row) => row.textContent);
    expect(values[1]).toContain("–");
    expect(values[1]).not.toContain("0 €");
  });

  it("offers retry without resetting either group when the comparison history fails", async () => {
    api.series.mockResolvedValueOnce({ appliedFilters: { availability: "current", interval: "week" }, marketOverTime: [] });
    api.series.mockRejectedValueOnce(new ApiError("Unavailable", 503));
    const container = document.createElement("div");
    container.innerHTML = renderToStaticMarkup(await AnalysisPage({ searchParams: Promise.resolve({ make: "Toyota", comparing: "1", compareMake: "Tesla" }) }));
    expect(container.textContent).toContain("Your filters are kept in the address");
    expect(container.querySelector(".panel button")?.textContent).toBe("Try again");
  });
});
