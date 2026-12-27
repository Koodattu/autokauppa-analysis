import { listingIdSchema } from "@nettiauto/schemas";

export const website = "autokauppa.koodattu.dev";
const sections = ["/", "/analyze", "/listings", "/compare", "/lookup", "/methodology"];
const listingPage = "/listings/:id";

export function publicPage(pathname: string) {
  if (sections.includes(pathname)) return pathname;
  if (pathname.startsWith("/listings/") && listingIdSchema.safeParse(pathname.slice("/listings/".length)).success) {
    return listingPage;
  }
}

export function visitEvent(input: unknown) {
  if (!input || typeof input !== "object" || !("path" in input)) return null;
  const pathname = input.path;
  if (typeof pathname !== "string" || (pathname !== listingPage && !sections.includes(pathname))) return null;
  const size = Object.keys(input).length;
  if (size === 1) return { type: "pageview", pathname };
  if (size !== 3 || !("metric" in input) || !("value" in input)) return null;

  const { metric, value } = input;
  if (typeof metric !== "string" || !["LCP", "INP", "FCP", "TTFB", "CLS"].includes(metric)) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > (metric === "CLS" ? 100 : 120000)) return null;
  const rounded = metric === "CLS" ? Math.round(value * 10000) / 10000 : Math.round(value);
  return { type: "performance", pathname, [metric.toLowerCase()]: rounded };
}
