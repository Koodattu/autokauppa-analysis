import Link from "next/link";
import type { ListingTableItem } from "@/lib/api";
import { formatCurrency, formatDate, formatKm, formatListingPrice } from "@/lib/format";
import { CarPhoto } from "./car-photo";
import { Icon } from "./ui-icon";
import { SaveCar } from "./saved-workspace";

type CarTableProps = {
  cars: ListingTableItem[];
  hrefFor: (listingId: string) => string;
  label: string;
  /** Asking and sold prices appear together, so each price names its type. */
  mixedPrices?: boolean;
  /** Prices belong to a past period; the linked details are newer. */
  historical?: boolean;
  /** Lets a listing link return to its row. */
  rowTargets?: boolean;
};

export function CarTable({ cars, hrefFor, label, mixedPrices, historical, rowTargets }: CarTableProps) {
  return (
    <table className="car-table" aria-label={label}>
      <thead>
        <tr>
          <th scope="col">Car</th>
          <th scope="col" className="number">Price</th>
          <th scope="col" className="number">Year</th>
          <th scope="col" className="number">Mileage</th>
          <th scope="col" className="features">Features</th>
          <th scope="col">Seller</th>
          {!historical && <th scope="col"><span className="sr-only">Save / compare</span></th>}
        </tr>
      </thead>
      <tbody>
        {cars.map((car, index) => {
          const name = [car.make, car.model].filter(Boolean).join(" ") || "Unknown listing";
          return (
            <tr key={car.listingId} id={rowTargets ? `car-${car.listingId}` : undefined} tabIndex={rowTargets ? -1 : undefined}>
              <td className="car">
                <Link className="car-link" prefetch={false} href={hrefFor(car.listingId)} target={historical ? "_blank" : undefined}>
                  <CarPhoto eager={index === 0} src={car.thumbnailUrl} />
                  <span>
                    <strong>{name}{historical && <Icon name="external" />}</strong>
                    {car.location && <small>{car.location}</small>}
                  </span>
                </Link>
              </td>
              <td className="price number">
                <strong>{formatListingPrice(car.askingPriceEur ?? car.observedSoldPriceEur)}</strong>
                <PriceNote car={car} mixed={mixedPrices} />
              </td>
              <td className="year number">{car.yearModel ?? "–"}</td>
              <td className="mileage number">{formatKm(car.mileageKm)}</td>
              <td className="features">
                {[car.fuelType, car.transmission, car.bodyType].filter(Boolean).join(" · ") || "Not recorded"}
              </td>
              <td className="seller">
                {(car.seller ?? car.sellerType) && <span>{car.seller ?? car.sellerType}</span>}
                <small>Seen {formatDate(car.lastSeenAt)}</small>
              </td>
              {!historical && (
                <td className="actions">
                  <SaveCar compact id={car.listingId} title={`${car.make} ${car.model} ${car.yearModel}`} />
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function PriceNote({ car, mixed }: { car: ListingTableItem; mixed?: boolean }) {
  return (
    <>
      {mixed && <small>{car.availability === "sold" ? "Shown on sold listing" : "Asking"}</small>}
      {car.priceReductionEur ? <small className="price-cut">Last cut {formatCurrency(car.priceReductionEur)}</small> : null}
    </>
  );
}
