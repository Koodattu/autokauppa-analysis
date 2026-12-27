import Link from "next/link";
import { ApiError, getListings } from "@/lib/server-api";
import { formatCurrency, formatKm } from "@/lib/format";
import { CarPhoto } from "./car-photo";

const PRICE_MAX = 30_000;
const SHOWN = 8;
const SCOPE = `availability=current&activity=priceReduced&sort=priceReductionDesc&priceMax=${PRICE_MAX}`;

/** Photos and prices of the cars whose asking price fell most in the last seven days. */
export async function PriceCuts() {
  let items;
  try {
    ({ items } = await getListings(`?${SCOPE}&pageSize=24`, { next: { revalidate: 300 } }));
  } catch (error) {
    // The rest of the overview does not depend on this list.
    if (error instanceof ApiError) return null;
    throw error;
  }
  const cars = items.flatMap((car) => {
    const { askingPriceEur: price, priceReductionEur: cut } = car;
    // A price cut to less than half is nearly always a placeholder such as 99 €.
    return price && cut && cut < price ? [{ ...car, price, cut }] : [];
  }).slice(0, SHOWN);
  if (!cars.length) return null;
  return (
    <section className="pane price-cuts">
      <div className="pane-head">
        <h2>Biggest price cuts, 7 days</h2>
        <span className="pane-meta">Up to {formatCurrency(PRICE_MAX)}</span>
        <Link className="button-link secondary-button" href={`/listings?${SCOPE}`}>All price cuts</Link>
      </div>
      <ul className="car-cards">
        {cars.map((car) => (
          <li key={car.listingId}>
            <Link prefetch={false} href={`/listings/${car.listingId}`}>
              <CarPhoto src={car.thumbnailUrl} />
              <span className="car-name">{car.make} {car.model}</span>
              <span className="car-facts">{[car.yearModel, car.mileageKm !== null && formatKm(car.mileageKm)].filter(Boolean).join(", ")}</span>
              <span className="car-price">
                <strong>{formatCurrency(car.price)}</strong>
                <span className="price-drop">−{formatCurrency(car.cut)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
