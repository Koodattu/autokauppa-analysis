import Link from "next/link";
import { CarTable } from "../car-table";
import { redirect } from "next/navigation";
import { SaveSearch } from "../saved-workspace";
import { RetryButton } from "../retry-button";
import {
  ApiError,
  getFilterMetadata,
  getListings,
  type FilterMetadata,
  type ListingSearchResponse,
} from "@/lib/server-api";
import { formatDateTime, formatNumber } from "@/lib/format";
import { MarketFilterForm, type PageSearchParams } from "../market-filter-form";
import { MarketCoverage } from "../market-coverage";
import { SiteHeader } from "../site-header";
import { ResultSort } from "../result-sort";
import {
  resolveListingNavigation,
  singleSearchParam,
  type ListingNavigation,
} from "@/lib/url-filter-navigation";

type PageProps = {
  searchParams: Promise<PageSearchParams>;
};

export default async function ListingsPage({ searchParams }: PageProps) {
  const params: PageSearchParams = { availability: "current", sort: "firstSeenDesc", ...await searchParams };
  const navigation = resolveListingNavigation(params);
  if (!navigation) {
    return <ListingsError error={new ApiError("Invalid Listing View", 400)} />;
  }
  const result = await loadListingsData(navigation);

  if (!result.ok) {
    return <ListingsError error={result.error} />;
  }

  const { filters, listings } = result.data;
  const vehicle = [singleSearchParam(params.make), singleSearchParam(params.model)].filter(Boolean).join(" ");
  if (listings.pagination.page > listings.pagination.totalPages) {
    redirect(navigation.pageHref(listings.pagination.totalPages));
  }

  return (
    <main className="shell public-shell">
      <SiteHeader active="listings" />
      <section className="page-heading">
        <h1>{vehicle ? `${vehicle} listings` : "Listings"}</h1>
        <div className="heading-actions">
          <Link className="button-link secondary-button" href={navigation.analyticsHref}>
            Price history
          </Link>
          <SaveSearch href={navigation.pageHref(listings.pagination.page)} title={vehicle || "Car search"} />
        </div>
      </section>

      <MarketFilterForm key={navigation.queryString} action="/listings" filters={filters} params={params} variant="listings" />

      <section id="listing-results" className="section results" aria-label="Listings">
        <div className="results-heading">
          <div>
            <h2>{formatNumber(listings.pagination.totalItems)} {listings.pagination.totalItems === 1 ? "listing" : "listings"}</h2>
            <p>Observed through {formatDateTime(listings.coverage.lastRelevantCrawlAt)}</p>
          </div>
          <ResultSort href={navigation.pageHref(listings.pagination.page)} />
        </div>
        <MarketCoverage coverage={listings.coverage} />
        {params.availability !== "current" && <p className="muted">Sold listings show the advertised price. The sale price is unknown.</p>}
        {listings.items.length === 0 ? (
          <div className="empty-state">
            <h2>No matching listings</h2>
            <p>Widen the year, price, or mileage range.</p>
            <div className="empty-actions">
              <Link className="button-link" href={`/listings?sort=${encodeURIComponent(singleSearchParam(params.sort))}#listing-results`}>
                Reset filters
              </Link>
              <Link className="button-link secondary-button" href={navigation.analyticsHref}>
                Price history
              </Link>
            </div>
          </div>
        ) : (
          <CarTable
            cars={listings.items}
            hrefFor={(id) => navigation.detailHref(id, true)}
            label="Matching listings"
            mixedPrices={params.availability === "all"}
            rowTargets
          />
        )}
      </section>

      <Pagination listings={listings} navigation={navigation} />
    </main>
  );
}

function Pagination({
  listings,
  navigation,
}: {
  listings: ListingSearchResponse;
  navigation: ListingNavigation;
}) {
  const { page, totalPages } = listings.pagination;
  if (totalPages <= 1) {
    return null;
  }
  return (
    <nav className="pagination" aria-label="Listings pagination">
      {page > 1 ? (
        <Link className="button-link secondary-button" href={`${navigation.pageHref(page - 1)}#listing-results`} rel="prev">
          Previous
        </Link>
      ) : (
        <span className="button-link secondary-button disabled" aria-disabled="true">Previous</span>
      )}
      <span>
        {page} / {totalPages}
      </span>
      {page < totalPages ? (
        <Link className="button-link secondary-button" href={`${navigation.pageHref(page + 1)}#listing-results`} rel="next">
          Next
        </Link>
      ) : (
        <span className="button-link secondary-button disabled" aria-disabled="true">Next</span>
      )}
    </nav>
  );
}

async function loadListingsData(navigation: ListingNavigation): Promise<
  | { ok: true; data: { filters: FilterMetadata; listings: ListingSearchResponse } }
  | { ok: false; error: unknown }
> {
  try {
    const query = navigation.queryString ? `?${navigation.queryString}` : "";
    const filterQuery = navigation.filterMetadataQueryString
      ? `?${navigation.filterMetadataQueryString}`
      : "";
    const [filters, listings] = await Promise.all([
      getFilterMetadata(filterQuery),
      getListings(query),
    ]);
    return { ok: true, data: { filters, listings } };
  } catch (error) {
    return { ok: false, error };
  }
}

function ListingsError({ error }: { error: unknown }) {
  const invalid = error instanceof ApiError && error.status === 400;
  const message =
    invalid
      ? "Check the selected filters and try again."
      : "Listings are temporarily unavailable.";
  return (
    <main className="shell public-shell">
      <SiteHeader active="listings" />
      <section className="panel error-state page-error">
        <h1>Listings unavailable</h1>
        <p>{message}</p>
        <p className="state-guidance">{invalid ? "Reset the scope to choose a valid combination." : "Your filters and page are kept. Try again shortly."}</p>
        {invalid ? <Link className="button-link" href="/listings">Reset listing scope</Link> : <RetryButton />}
      </section>
    </main>
  );
}
