import Link from "next/link";
import { CarTable, SIMILAR_TITLE } from "../car-table";
import { redirect } from "next/navigation";
import { SaveSearch } from "../saved-workspace";
import { RetryButton } from "../retry-button";
import {
  ApiError,
  getFilterMetadata,
  getListings,
  getPriceResearch,
  type FilterMetadata,
  type ListingSearchResponse,
} from "@/lib/server-api";
import type { ResearchResponse } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { similarPriceLookup } from "@/lib/price-position";
import { MarketFilterForm, type PageSearchParams } from "../market-filter-form";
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
  const result = await loadListingsData(navigation, params);

  if (!result.ok) {
    return <ListingsError error={result.error} />;
  }

  const { filters, listings, similar } = result.data;
  const vehicle = [singleSearchParam(params.make), singleSearchParam(params.model)].filter(Boolean).join(" ");
  if (listings.pagination.page > listings.pagination.totalPages) {
    redirect(navigation.pageHref(listings.pagination.totalPages));
  }
  const similarPrice = similar && similarPriceLookup(similar.yearMileage, { make: params.make, model: params.model });
  const pageHref = navigation.pageHref(listings.pagination.page);

  return (
    <main className="shell public-shell">
      <SiteHeader active="listings" />
      <div className="workbench">
        <aside className="rail" aria-label="Filters">
          <section className="pane">
            <div className="pane-head"><h2>Filters</h2></div>
            <MarketFilterForm key={navigation.queryString} action="/listings" filters={filters} params={params} variant="listings" />
          </section>
        </aside>
        <div className="content">
          <div className="page-heading">
            <h1>{vehicle ? `${vehicle} listings` : "Listings"}</h1>
            <p>{formatNumber(listings.pagination.totalItems)} {listings.pagination.totalItems === 1 ? "listing" : "listings"}</p>
            <div className="heading-actions">
              <ResultSort href={pageHref} />
              <Link className="button-link secondary-button" href={navigation.analyticsHref}>
                Price history
              </Link>
              <SaveSearch href={pageHref} title={vehicle || "Car search"} />
            </div>
          </div>
          <section id="listing-results" className="pane results" aria-label="Listings">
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
              <div className="table-scroll" role="region" aria-label="Listing table" tabIndex={0}>
                <CarTable
                  cars={listings.items}
                  hrefFor={(id) => navigation.detailHref(id, true)}
                  label="Matching listings"
                  mixedPrices={params.availability === "all"}
                  rowTargets
                  reference={similarPrice && { label: "vs similar", title: SIMILAR_TITLE, priceFor: (car) => similarPrice(car.yearModel, car.mileageKm) }}
                  sorting={{ href: pageHref, param: "sort", anchor: "listing-results" }}
                />
              </div>
            )}
          </section>
          <Pagination listings={listings} navigation={navigation} />
        </div>
      </div>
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

async function loadListingsData(navigation: ListingNavigation, params: PageSearchParams): Promise<
  | { ok: true; data: { filters: FilterMetadata; listings: ListingSearchResponse; similar: ResearchResponse | null } }
  | { ok: false; error: unknown }
> {
  try {
    const query = navigation.queryString ? `?${navigation.queryString}` : "";
    const filterQuery = navigation.filterMetadataQueryString
      ? `?${navigation.filterMetadataQueryString}`
      : "";
    const make = singleSearchParam(params.make);
    const model = singleSearchParam(params.model);
    const [filters, listings, similar] = await Promise.all([
      getFilterMetadata(filterQuery),
      getListings(query),
      // Prices of the whole model, so a price or year filter does not change what "similar" means.
      // The listings stay usable without this column.
      make && model
        ? getPriceResearch(`?${new URLSearchParams({ make, model, availability: singleSearchParam(params.availability) })}`)
            .catch((error: unknown) => { if (error instanceof ApiError) return null; throw error; })
        : null,
    ]);
    return { ok: true, data: { filters, listings, similar } };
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
