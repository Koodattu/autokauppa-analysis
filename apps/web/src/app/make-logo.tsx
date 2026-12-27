/** Makes with a file in public/makes. Paths come from Simple Icons (CC0); the marks belong to their owners. */
const LOGOS = new Set([
  "acura", "alfa-romeo", "aston-martin", "audi", "bentley", "bmw", "cadillac", "chevrolet", "chrysler", "citroen",
  "dacia", "ds", "ferrari", "fiat", "ford", "honda", "hyundai", "infiniti", "iveco", "jaguar", "jeep", "kia", "lada",
  "lamborghini", "land-rover", "man", "maserati", "mazda", "mercedes-benz", "mg", "mini", "mitsubishi", "nissan",
  "opel", "peugeot", "polestar", "porsche", "ram", "renault", "rolls-royce", "scania", "seat", "skoda", "smart",
  "subaru", "suzuki", "tesla", "toyota", "vauxhall", "volkswagen", "volvo",
]);

const slug = (make: string) => make.toLowerCase().replaceAll(" ", "-");

export const hasMakeLogo = (make: string) => LOGOS.has(slug(make));

/** A make's logo in one ink, or its initial. Decorative: the make is always written beside it. */
export function MakeLogo({ make }: { make: string }) {
  return (
    <span className="make-logo" aria-hidden="true">
      {hasMakeLogo(make) ? <i style={{ maskImage: `url(/makes/${slug(make)}.svg)` }} /> : make.slice(0, 1)}
    </span>
  );
}
