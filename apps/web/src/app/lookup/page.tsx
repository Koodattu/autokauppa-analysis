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
    <div className="page-heading"><h1>{unavailable ? "Listing lookup is temporarily unavailable" : id ? "This listing has not been collected" : value ? "Check the listing address" : "Check a listing’s price"}</h1></div>
    <div className="lookup-page">
      <section className="pane lookup-main" aria-label="Find a listing">
        {value && <p id="lookup-guidance">{unavailable ? "Your address is kept below. Try again shortly." : id ? "Try another listing, or research similar cars in the dataset." : "Use a Nettiauto link or numeric ID."}</p>}
        <ListingLookupForm value={value} invalid={Boolean(value) && !id} />
        {value && <p><Link href="/analyze">Research similar cars</Link></p>}
      </section>
      <section className="pane">
        <div className="pane-head"><h2>Example result</h2></div>
        <figure className="gauge-example">
          <div className="sticker"><span className="price-label">Asking price</span><strong className="price-value">12 900 €</strong></div>
          <p className="price-verdict"><strong>2 600 € below</strong> the comparable median</p>
          <PriceGauge p25={14200} median={15500} p75={17100} price={12900} from={10500} to={20000} label="Example: a car priced below the middle 50% of comparable prices" />
          <ul className="gauge-key" aria-hidden="true">
            <li><GaugeMark of="car" />This car</li>
            <li><GaugeMark of="median" />Median</li>
            <li><GaugeMark of="range" />Middle 50%</li>
          </ul>
        </figure>
      </section>
      <section className="pane">
        <div className="pane-head"><h2>What the price is compared with</h2></div>
        <dl className="summary-list">
          <div><dt>Car</dt><dd>Same make and model</dd></div>
          <div><dt>Model year</dt><dd>Within 1 year</dd></div>
          <div><dt>Mileage</dt><dd>Within 25,000 km or 20%, whichever is larger</dd></div>
          <div><dt>Fuel, transmission, body</dt><dd>Same when recorded</dd></div>
        </dl>
      </section>
    </div></main>;
}
