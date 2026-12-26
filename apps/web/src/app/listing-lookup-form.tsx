export function ListingLookupForm({ value = "", invalid = false, secondary = false }: { value?: string; invalid?: boolean; secondary?: boolean }) {
  return <form className="lookup-form" action="/lookup">
    <label>
      <span>Nettiauto link or listing ID</span>
      <input name="listing" required maxLength={300} defaultValue={value}
        aria-invalid={invalid || undefined} aria-describedby={invalid ? "lookup-guidance" : undefined}
        placeholder="https://www.nettiauto.com/…" />
    </label>
    <button type="submit" className={secondary ? "secondary-button" : undefined}>Check price</button>
  </form>;
}
