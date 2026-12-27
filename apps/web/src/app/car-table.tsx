import Link from "next/link";
import type { ListingTableItem } from "@/lib/api";
import { formatCurrency, formatDate, formatKm, formatListingPrice } from "@/lib/format";
import { priceDifference } from "@/lib/price-position";
import { CarPhoto } from "./car-photo";
import { Icon } from "./ui-icon";
import { PriceDelta } from "./price-delta";
import { SaveCar } from "./saved-workspace";

export const SIMILAR_TITLE = "Compared with the median for the same model year and 25,000 km mileage band";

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
  /** Adds a column with each price against a reference price. */
  reference?: { label: string; title: string; priceFor: (car: ListingTableItem) => number | null } | null;
  /** Makes price, year and mileage headings sort the results. */
  sorting?: { href: string; param: "sort" | "compareSort"; anchor: string };
};

/** The class decides which columns a narrow table drops first. */
const FACTS: Array<[heading: string, className: string, valueOf: (car: ListingTableItem) => string | null | undefined]> = [
  ["Fuel", "fuel", (car) => car.fuelType],
  ["Transmission", "gearbox", (car) => car.transmission],
  ["Body style", "body", (car) => car.bodyType],
  ["Location", "location", (car) => car.location],
  ["Seller", "seller", (car) => car.seller ?? car.sellerType],
];

const SORTS = {
  price: ["priceAsc", "priceDesc"],
  year: ["yearDesc"],
  mileage: ["mileageAsc", "mileageDesc"],
} as const;

export function CarTable({ cars, hrefFor, label, mixedPrices, historical, rowTargets, reference, sorting }: CarTableProps) {
  // A column with nothing recorded for any car is left out.
  const compared = reference && cars.some((car) => reference.priceFor(car) !== null) ? reference : null;
  const facts = FACTS.filter(([, , valueOf]) => cars.some(valueOf));
  return (
    <div className="car-table-frame">
      <table className="car-table" aria-label={label}>
        <thead>
          <tr>
            <th scope="col">Car</th>
            <SortHeading column="price" sorting={sorting}>Price</SortHeading>
            {compared && <th scope="col" className="number" title={compared.title}>{compared.label}</th>}
            <SortHeading column="year" sorting={sorting}>Year</SortHeading>
            <SortHeading column="mileage" sorting={sorting}>Mileage</SortHeading>
            {facts.map(([heading, className]) => <th key={heading} className={className} scope="col">{heading}</th>)}
            <th scope="col" className="seen number">Last seen</th>
            {!historical && <th scope="col"><span className="sr-only">Save / compare</span></th>}
          </tr>
        </thead>
        <tbody>
          {cars.map((car, index) => {
            const name = [car.make, car.model].filter(Boolean).join(" ") || "Unknown listing";
            const price = car.askingPriceEur ?? car.observedSoldPriceEur;
            return (
              <tr key={car.listingId} id={rowTargets ? `car-${car.listingId}` : undefined} tabIndex={rowTargets ? -1 : undefined}>
                <td className="car">
                  <Link className="car-link" prefetch={false} href={hrefFor(car.listingId)} target={historical ? "_blank" : undefined}>
                    <CarPhoto eager={index === 0} src={car.thumbnailUrl} />
                    <strong>{name}{historical && <Icon name="external" />}</strong>
                  </Link>
                </td>
                <td className="price number">
                  <strong>{formatListingPrice(price)}</strong>
                  {mixedPrices && <small className={car.availability === "sold" ? "sold-price" : undefined}>{car.availability === "sold" ? "Sold listing" : "Asking"}</small>}
                  {car.priceReductionEur ? <small className="price-cut">Last cut {formatCurrency(car.priceReductionEur)}</small> : null}
                </td>
                {compared && (
                  <td className={compared.priceFor(car) === null ? "reference number unknown" : "reference number"} data-label={compared.label}>
                    <PriceDelta value={priceDifference(price, compared.priceFor(car))} />
                  </td>
                )}
                <td className="fact number">{car.yearModel ?? "–"}</td>
                <td className="fact number">{formatKm(car.mileageKm)}</td>
                {facts.map(([heading, className, valueOf]) => {
                  const value = valueOf(car);
                  return <td key={heading} className={`fact ${className}${value ? "" : " unknown"}`} title={value ?? undefined}>{value ?? "–"}</td>;
                })}
                <td className="seen number">{formatDate(car.lastSeenAt)}</td>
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
    </div>
  );
}

function SortHeading({ column, sorting, children }: { column: keyof typeof SORTS; sorting: CarTableProps["sorting"]; children: string }) {
  if (!sorting) return <th scope="col" className="number">{children}</th>;
  const url = new URL(sorting.href, "https://scope.invalid");
  const orders: readonly string[] = SORTS[column];
  const current = orders.indexOf(url.searchParams.get(sorting.param) ?? "");
  url.searchParams.set(sorting.param, orders[(current + 1) % orders.length]);
  url.searchParams.delete(sorting.param === "sort" ? "page" : "comparePage");
  const descending = orders[current]?.endsWith("Desc");
  return (
    <th scope="col" className="number" aria-sort={current < 0 ? undefined : descending ? "descending" : "ascending"}>
      <Link prefetch={false} className={current < 0 ? "sort-link" : "sort-link active"} href={`${url.pathname}${url.search}#${sorting.anchor}`}>
        {children}<Icon name={current >= 0 && !descending ? "up" : "down"} />
      </Link>
    </th>
  );
}
