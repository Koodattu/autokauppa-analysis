import type { CoverageMetadata } from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/format";

export function MarketCoverage({ coverage }: { coverage: CoverageMetadata }) {
  const status = coverageStatus(coverage.completeness);
  return (
    <details className="market-coverage">
      <summary>
        <span className={`status-badge ${status.tone}`}>{status.label}</span>
        <span>{status.description}</span>
      </summary>
      <dl>
        <CoverageFact label="Updated through" value={formatDateTime(coverage.lastRelevantCrawlAt)} />
        <CoverageFact label="Sample" value={`${formatNumber(coverage.sampleSize)} listings`} />
        <CoverageFact label="Includes" value={includedListings(coverage)} />
        <CoverageFact label="Basis" value={dataBasis(coverage.dataSource)} />
      </dl>
    </details>
  );
}

function CoverageFact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function coverageStatus(completeness: CoverageMetadata["completeness"]) {
  if (completeness === "complete") {
    return {
      label: "Collection complete",
      tone: "",
      description: "Some listing details may be missing.",
    };
  }
  if (completeness === "partial") {
    return {
      label: "Partial coverage",
      tone: "status-warning",
      description: "Some observations are missing. Treat small differences and short-term movement cautiously.",
    };
  }
  return {
    label: "Unconfirmed coverage",
    tone: "status-warning",
    description: "Coverage could not be confirmed. Use this view as directional evidence only.",
  };
}

function includedListings(coverage: CoverageMetadata) {
  if (coverage.includesCurrent && coverage.includesSold) {
    return "Current and marked sold";
  }
  if (coverage.includesCurrent) {
    return "Current listings";
  }
  if (coverage.includesSold) {
    return "Listings marked sold";
  }
  return "No listings";
}

function dataBasis(source: CoverageMetadata["dataSource"]) {
  return source === "search_and_detail_data"
    ? "Listing and vehicle-detail observations"
    : "Listing observations";
}
