// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { MarketOverTimePoint } from "@nettiauto/schemas";
import { ResearchHistory } from "./research-history";

const month = (bucket: string, price: number, prices: number): MarketOverTimePoint => ({
  bucket, listingCount: prices, activeCount: prices, soldCount: null, newListingCount: 0,
  includesCurrentRun: true, includesSoldRun: false, medianAskingPriceEur: price, medianObservedSoldPriceEur: null,
  sampleSize: prices, askingPriceSampleSize: prices, observedSoldPriceSampleSize: 0,
});

let container: HTMLDivElement;
let root: Root;
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  await act(async () => root.render(
    <ResearchHistory
      primary={{ appliedFilters: { availability: "current", interval: "month" },
        marketOverTime: [month("2026-10-01", 10_000, 40), month("2026-11-01", 13_000, 50), month("2026-12-01", 13_000, 60)] }}
      comparison={null}
      params={{ availability: "current" }}
      collectedTo="2026-12-27 06:05:26+00"
    />,
  ));
  const slider = container.querySelector("input")!;
  vi.spyOn(slider, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 570, 100));
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const slider = () => container.querySelector("input")!;
const tip = () => container.querySelector(".chart-tip")?.textContent;
const pointer = (type: string, clientX = 0) => act(async () => {
  slider().dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: "mouse", clientX, clientY: 50 }));
});

it("shows the price of the day under the cursor and marks days between recordings as estimates", async () => {
  expect(tip()).toBeUndefined();
  // October ends on day 0 and collection on day 57, so 10 px is one day.
  await pointer("pointermove", 100);
  expect(tip()).toBe("10 Nov 2026estimateAsking11\u00a0000 €");
  await pointer("pointermove", 303);
  expect(tip()).toBe("Nov 2026Asking13\u00a0000 €50 prices");
  await pointer("pointerout");
  expect(tip()).toBeUndefined();
});

it("steps between recorded prices with the arrow keys", async () => {
  const press = (key: string) => act(async () => { slider().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); });
  await press("ArrowLeft");
  expect(slider().getAttribute("aria-valuetext")).toBe("Nov 2026, Asking 13\u00a0000 €, 50 prices");
  await press("ArrowLeft");
  await press("ArrowLeft");
  expect(tip()).toBe("Oct 2026Asking10\u00a0000 €40 prices");
});
