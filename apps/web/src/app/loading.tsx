import { SiteHeader } from "./site-header";

export default function Loading() {
  return (
    <main className="shell public-shell" aria-busy="true" aria-label="Loading page">
      <SiteHeader />
      <span className="sr-only" role="status">Loading page</span>
      <div className="workbench">
        <div className="skeleton-block skeleton-filter" />
        <div className="content">
          <div className="skeleton-block skeleton-title" />
          <div className="skeleton-block skeleton-content" />
        </div>
      </div>
    </main>
  );
}
