// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { MarketCoverage } from "./market-coverage";

it.each(["complete", "partial", "unknown"] as const)("explains %s coverage without opening the details", (completeness) => {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(<MarketCoverage coverage={{ completeness, sampleSize: 48,
    lastRelevantCrawlAt: "2026-10-02T10:00:00Z", includesCurrent: true, includesSold: false, dataSource: "search_result_data" }} />);
  const details = container.querySelector("details")!;
  const summary = details.querySelector("summary")!;
  expect(details.open).toBe(false);
  expect(summary.textContent).toContain({ complete: "Collection complete", partial: "Partial", unknown: "Unconfirmed" }[completeness]);
  expect(details.textContent).toContain("48 listings");
  if (completeness === "partial") expect(summary.textContent).toContain("Some observations are missing");
  if (completeness === "unknown") expect(summary.textContent).toContain("Coverage could not be confirmed");
});
