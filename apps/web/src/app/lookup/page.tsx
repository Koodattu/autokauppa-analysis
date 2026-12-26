import Link from "next/link";
import { redirect } from "next/navigation";
import { ApiError, getListingLookup } from "@/lib/server-api";
import { sourceListingId } from "@/lib/listing-lookup";
import { SiteHeader } from "../site-header";
import { GaugeMark, PriceGauge } from "../price-gauge";
import { ListingLookupForm } from "../listing-lookup-form";
export default async function Lookup({ searchParams }: { searchParams: Promise<{ listing?: string }> }) {
  const { listing } = await searchParams;
  const id = typeof listing === "string" ? sourceListingId(listing) : null;
  let found: string | null = null;
  let unavailable = false;
  if (id) {
    try { found = (await getListingLookup(id)).listingId; }
    catch (error) { if (!(error instanceof ApiError)) throw error; unavailable = error.status !== 404; }
  }
  if (found) redirect(`/listings/${found}`);
  const value = typeof listing === "string" ? listing : "";
  return <main className="shell public-shell"><SiteHeader active="lookup" />
    <section className="page-heading"><h1>{unavailable ? "Listing lookup is temporarily unavailable" : id ? "This listing has not been collected" : value ? "Check the listing address" : "Check a listing’s price"}</h1></section>
    <div className="lookup-page"><section className="panel" aria-label="Find a listing">
    {value && <p id="lookup-guidance" className="muted">{unavailable ? "Your address is kept below. Try again shortly." : id ? "Try another listing, or research similar cars in the dataset." : "Use a Nettiauto link or numeric ID."}</p>}
    <ListingLookupForm value={value} invalid={Boolean(value) && !id} />
    {value && <p><Link href="/analyze">Research similar cars</Link></p>}
  </section>
  <section>
    <h2>What the price is compared with</h2>
    <p>Listings of the same make and model, within one model year. Mileage must be within 25,000 km or 20%, whichever is larger.</p>
    <figure className="gauge-example">
      <figcaption>Example result</figcaption>
      <PriceGauge p25={42} median={58} p75={72} price={24} to={100} label="Example: a car priced below the middle 50% of comparable prices" />
      <ul className="gauge-key" aria-hidden="true">
        <li><GaugeMark of="car" />This car</li>
        <li><GaugeMark of="median" />Median</li>
        <li><GaugeMark of="range" />Middle 50%</li>
      </ul>
    </figure>
    <Link href="/methodology">Data guide</Link>
  </section></div></main>;
}
