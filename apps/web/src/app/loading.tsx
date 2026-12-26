import { SiteHeader } from "./site-header";

export default function Loading() {
  return (
    <main className="shell public-shell" aria-busy="true" aria-label="Loading page">
      <SiteHeader />
      <span className="sr-only" role="status">Loading page</span>
      <div className="page-heading">
        <div className="skeleton-block skeleton-title" />
      </div>
      <div className="skeleton-block skeleton-filter" />
      <div className="skeleton-block skeleton-content" />
    </main>
  );
}
