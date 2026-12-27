import Link from "next/link";
import { Icon } from "./ui-icon";
import { ThemeToggle } from "./theme-toggle";

const destinations = [
  ["overview", "/", "Market", "market"],
  ["analyze", "/analyze", "Research", "chart"],
  ["listings", "/listings", "Listings", "cars"],
  ["compare", "/compare", "Saved & compare", "bookmark"],
] as const;

export function SiteHeader({ active }: { active?: (typeof destinations)[number][0] | "lookup" | "methodology" | "admin" }) {
  return (
    <header className="site-header">
      <Link className="brand" href="/" aria-label="Nettiauto Analytics home">
        <span className="brand-mark" aria-hidden="true">
          <svg
            viewBox="0 0 32 28"
            width="32"
            height="28"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinejoin="round"
            strokeLinecap="round"
          >
            <path d="M2 19h3l4-9 10-3 6 7 5 1v4h-3M11 19h10M10 14h8l5-10" />
            <circle cx="8" cy="19" r="3" />
            <circle cx="24" cy="19" r="3" />
          </svg>
        </span>
        <span className="brand-name">
          Nettiauto <span>Analytics</span>
        </span>
      </Link>
      <nav className="site-nav" aria-label="Main navigation">
        {destinations.map(([page, href, label, icon]) => (
          <Link
            key={page}
            href={href}
            prefetch={false}
            data-page={page}
            className={active === page ? "active" : undefined}
            aria-current={active === page ? "page" : undefined}
          >
            <Icon name={icon} />
            <span>{label}</span>
          </Link>
        ))}
      </nav>
      <div className="header-tools">
        {active === "admin" ? (
          <Link className="admin-link active" href="/admin/crawler" aria-current="page">
            Admin
          </Link>
        ) : (
          <>
            {active !== "lookup" && (
              <form className="header-lookup" action="/lookup" role="search" aria-label="Check a listing’s price">
                <input name="listing" required maxLength={300} aria-label="Nettiauto link or listing ID" placeholder="Paste a Nettiauto link or ID" />
                <button type="submit">Check price</button>
              </form>
            )}
            <Link className={active === "lookup" ? "tool-link" : "tool-link lookup-link"} href="/lookup" aria-current={active === "lookup" ? "page" : undefined}>
              <Icon name="search" />
              Check a listing
            </Link>
            <Link className="tool-link" href="/methodology" aria-current={active === "methodology" ? "page" : undefined}>
              <Icon name="info" />
              <span className="tool-label">Data guide</span>
            </Link>
          </>
        )}
        <ThemeToggle />
      </div>
    </header>
  );
}
