// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import ListingPage from "./page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const detail = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server-api", async () => ({
  ApiError: (await import("@/lib/api")).ApiError,
  getPublicListingDetail: detail,
}));

it("keeps the originating saved workspace reachable during a recoverable detail failure", async () => {
  detail.mockRejectedValueOnce(new ApiError("Temporarily unavailable", 503));
  const returnTo = "/compare?ids=a,b&reference=b&differences=1#saved-workspace";
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(await ListingPage({
    params: Promise.resolve({ listingId: "00000000-0000-4000-8000-000000000001" }),
    searchParams: Promise.resolve({ returnTo }),
  }));
  expect(container.textContent).toContain("Listing is temporarily unavailable");
  const link = [...container.querySelectorAll("a")].find((item) => item.textContent === "Back to saved workspace");
  expect(link?.getAttribute("href")).toBe(returnTo);
  expect(container.querySelector(".panel button")?.textContent).toBe("Try again");
});

it("keeps the sold ad amount out of the asking price change", async () => {
  const listingId = "00000000-0000-4000-8000-000000000001";
  detail.mockResolvedValueOnce({
    listing: { listingId, availability: "sold", askingPriceEur: null, observedSoldPriceEur: 8000, sourceAttribution: {} },
    marketContext: { sampleSize: 0, medianPriceEur: null, priceP25Eur: null, priceP75Eur: null, pricePercentile: null, observedDays: 3, recordedPriceChangeCount: 2 },
    imageMetadata: [],
    history: [
      { observedAt: "2026-09-01", askingPriceEur: 11000 },
      { observedAt: "2026-09-02", askingPriceEur: 10000 },
      { observedAt: "2026-09-03", askingPriceEur: null, observedSoldPriceEur: 8000 },
    ],
  });
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(await ListingPage({
    params: Promise.resolve({ listingId }), searchParams: Promise.resolve({}),
  }));
  expect(container.querySelector(".history-insight")?.textContent).toContain("1\u00a0000 € lower");
  expect(container.querySelector(".listing-price")?.textContent).toContain("actual sale price is unknown");
});
