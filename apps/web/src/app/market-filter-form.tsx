"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useId, useRef, useState, useTransition } from "react";
import { analysisQueryUrlFilter, listingSearchUrlFilter } from "@nettiauto/schemas";
import type { FilterMetadata } from "@/lib/api";
import { formatPageFilters, singleSearchParam as single, type WebSearchParams } from "@/lib/url-filter-navigation";
import { selectedFilterLabels } from "@/lib/market-scope";

export type PageSearchParams = WebSearchParams;

type MarketFilterFormProps = {
  action: "/" | "/analyze" | "/listings";
  filters: FilterMetadata;
  params: PageSearchParams;
  variant: "analytics" | "listings";
  comparisonBase?: string;
  resultAnchor?: "primary-research" | "comparison-research" | "listing-results";
};

export function MarketFilterForm({ action, filters, params, variant, comparisonBase, resultAnchor }: MarketFilterFormProps) {
  const router = useRouter();
  const formId = useId();
  const initialMake = single(params.make);
  const initialModel = single(params.model);
  const [selectedMake, setSelectedMake] = useState(initialMake);
  const [selectedModel, setSelectedModel] = useState(initialModel);
  const [options, setOptions] = useState(filters);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState("");
  const [modelStatus, setModelStatus] = useState("");
  const [formError, setFormError] = useState("");
  const [invalidFields, setInvalidFields] = useState<string[]>([]);
  const [isPending, startTransition] = useTransition();
  const modelRequest = useRef<AbortController | null>(null);
  useEffect(() => () => modelRequest.current?.abort(), []);
  const advancedCount = countAdvancedFilters(params);
  const selectedCount = countSelectedFilters(params, variant);
  const resetParams = new URLSearchParams(comparisonBase ?? "");
  if (action === "/listings" && single(params.sort)) resetParams.set("sort", single(params.sort));
  for (const key of [...resetParams.keys()]) if (key.startsWith("compare")) resetParams.delete(key);
  if (comparisonBase !== undefined) resetParams.set("comparing", "1");
  if (comparisonBase === undefined && action === "/analyze") {
    for (const [key, value] of Object.entries(params)) {
      if (key.startsWith("compar") && typeof value === "string") resetParams.set(key, value);
    }
  }
  const resetHref = (resetParams.size ? `${action}?${resetParams}` : action) + (resultAnchor ? `#${resultAnchor}` : "");
  const selectedFilters = selectedFilterLabels(params, variant);
  const validationProps = (name: string) =>
    invalidFields.includes(name)
      ? { "aria-invalid": true as const, "aria-describedby": `${formId}-validation` }
      : {};

  async function selectMake(make: string) {
    modelRequest.current?.abort();
    const request = new AbortController();
    modelRequest.current = request;
    setSelectedMake(make);
    setSelectedModel("");
    setModelsError("");
    setModelStatus(make ? `Loading models for ${make}.` : "");

    if (make === initialMake) {
      setOptions(filters);
      setModelsLoading(false);
      setModelStatus(make ? `${filters.models.length} models available for ${make}.` : "");
      return;
    }

    setModelsLoading(true);
    try {
      const query = new URLSearchParams(make ? { make } : {});
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_BASE_PATH ?? "/api"}/filters?${query.toString()}`,
        { signal: AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]) },
      );
      if (!response.ok) {
        throw new Error("Model options request failed.");
      }
      const metadata = (await response.json()) as FilterMetadata;
      if (modelRequest.current === request && !request.signal.aborted) {
        setOptions(metadata);
        setModelStatus(make ? `${metadata.models.length} models available for ${make}.` : "");
      }
    } catch {
      if (modelRequest.current === request && !request.signal.aborted) {
        const message = "Models couldn’t be loaded. Use the make as a whole or retry.";
        setModelsError(message);
        setModelStatus(message);
      }
    } finally {
      if (modelRequest.current === request && !request.signal.aborted) {
        setModelsLoading(false);
      }
    }
  }

  return (
    <form
      className="filter-surface"
      action={action}
      method="get"
      aria-label={comparisonBase !== undefined ? "Comparison research filters" : action === "/analyze" ? "Primary research filters" : "Listing filters"}
      aria-busy={isPending}
      onChange={() => {
        if (formError) {
          setFormError("");
        }
        if (invalidFields.length > 0) {
          setInvalidFields([]);
        }
      }}
      onSubmit={(event) => {
        const validation = validateFilterForm(event.currentTarget, variant);
        if (validation) {
          event.preventDefault();
          setFormError(validation.message);
          setInvalidFields(validation.fields);
          const firstInvalidField = event.currentTarget.elements.namedItem(validation.fields[0]);
          if (firstInvalidField instanceof HTMLElement) {
            const group = firstInvalidField.closest("details");
            if (group) group.open = true;
            firstInvalidField.focus();
          }
          return;
        }
        setFormError("");
        setInvalidFields([]);
        let href = cleanFilterHref(event, action);
        if (comparisonBase !== undefined) {
          const base = new URLSearchParams(comparisonBase);
          for (const key of [...base.keys()]) if (key.startsWith("compare")) base.delete(key);
          for (const [key, value] of new URLSearchParams(href.split("?")[1])) {
            base.set(`compare${key[0].toUpperCase()}${key.slice(1)}`, value);
          }
          base.set("comparing", "1");
          href = `/analyze?${base}`;
        } else {
          const next = new URLSearchParams(href.split("?")[1]);
          for (const [key, value] of Object.entries(params)) {
            if (key.startsWith("compar") && typeof value === "string") next.set(key, value);
          }
          href = `${action}?${next}`;
        }
        startTransition(() => router.push(href + (resultAnchor ? `#${resultAnchor}` : "")));
      }}
    >
      <div className="filter-surface-header">
        <div>
          <h2>{comparisonBase !== undefined ? "Comparison group and period" : variant === "analytics" ? "Choose the cars to study" : "Narrow the listings"}</h2>
        </div>
        {selectedCount > 0 ? (
          <Link className="filter-reset" href={resetHref}>
            Reset {selectedCount} {selectedCount === 1 ? "filter" : "filters"}
          </Link>
        ) : (
          <span className="filter-scope">All passenger cars</span>
        )}
      </div>

      {selectedFilters.length > 0 ? (
        <div className="applied-filter-row" aria-label="Applied market scope">
          <span>Applied scope</span>
          <ul>
            {selectedFilters.map((filter) => (
              <li key={filter}>{filter}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="primary-filters">
        <FilterField label="Make">
          <select name="make" value={selectedMake} onChange={(event) => void selectMake(event.target.value)}>
            <option value="">All makes</option>
            {filters.makes.map((make) => (
              <option key={make} value={make}>
                {make}
              </option>
            ))}
          </select>
        </FilterField>
        <FilterField label="Model">
          <select
            name="model"
            value={selectedModel}
            disabled={!selectedMake || modelsLoading || Boolean(modelsError)}
            aria-busy={modelsLoading}
            onChange={(event) => setSelectedModel(event.target.value)}
          >
            <option value="">
              {modelsLoading ? "Loading…" : selectedMake ? "All models" : "Pick make"}
            </option>
            {!modelsLoading && !modelsError && options.models.map((model) => (
              <option key={model} value={model}>
                {model}
              </option>
            ))}
          </select>
        </FilterField>
        <FilterField label="Exact model year">
          <input
            name="modelYear"
            type="number"
            inputMode="numeric"
            min={options.yearRange.min ?? 1886}
            max={options.yearRange.max ?? 2100}
            defaultValue={single(params.modelYear)}
            placeholder="Any year"
            {...validationProps("modelYear")}
          />
        </FilterField>
        <FilterField label="Availability">
          <select name="availability" defaultValue={single(params.availability) || "current"}>
            <option value="all">Current + sold</option>
            <option value="current">Current</option>
            <option value="sold">Sold</option>
          </select>
        </FilterField>
        {variant === "listings" ? (
          <input type="hidden" name="sort" value={single(params.sort) || "firstSeenDesc"} />
        ) : null}
      </div>

      <div
        className={modelsError ? "filter-error" : "sr-only"}
        id={`${formId}-models`}
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        <span>{modelStatus}</span>
        {modelsError ? (
          <button type="button" onClick={() => void selectMake(selectedMake)}>
            Retry
          </button>
        ) : null}
      </div>

      {formError ? (
        <p className="filter-error" id={`${formId}-validation`} role="alert">
          <span>{formError}</span>
        </p>
      ) : null}

      {variant === "analytics" && <details className="date-filters" open={Boolean(params.from || params.to || params.interval)}>
        <summary>Observation dates</summary>
        <fieldset className="research-window">
          <legend className="sr-only">Observation dates</legend>
          <p>Leave dates empty for the latest stored listings. A historical window uses its last complete collections, not an average over the whole window.</p>
          <div className="filter-group-grid">
            <FilterField label="Observed from"><input name="from" type="date" defaultValue={single(params.from)} {...validationProps("from")} /></FilterField>
            <FilterField label="Observed to"><input name="to" type="date" defaultValue={single(params.to)} {...validationProps("to")} /></FilterField>
            <FilterField label="Time interval"><select name="interval" defaultValue={single(params.interval) || "week"}>
              <option value="day">Day</option><option value="week">Week</option><option value="month">Month</option>
            </select></FilterField>
          </div>
        </fieldset>
      </details>}

      <details className="advanced-filters" open={advancedCount > 0}>
        <summary>
          <span>Price, mileage and more</span>
          {advancedCount > 0 ? <span className="filter-count">{advancedCount}</span> : null}
        </summary>
        <div className="advanced-filter-groups">
          <fieldset className="filter-group">
            <legend>Vehicle range</legend>
            <p>Leave the year range empty when using an exact model year above.</p>
            <div className="filter-group-grid">
              <FilterField label="Year from">
                <input
                  name="modelYearFrom"
                  type="number"
                  inputMode="numeric"
                  min={options.yearRange.min ?? 1886}
                  max={options.yearRange.max ?? 2100}
                  defaultValue={single(params.modelYearFrom)}
                  {...validationProps("modelYearFrom")}
                />
              </FilterField>
              <FilterField label="Year to">
                <input
                  name="modelYearTo"
                  type="number"
                  inputMode="numeric"
                  min={options.yearRange.min ?? 1886}
                  max={options.yearRange.max ?? 2100}
                  defaultValue={single(params.modelYearTo)}
                  {...validationProps("modelYearTo")}
                />
              </FilterField>
              <FilterField label="Transmission">
                <select name="transmission" defaultValue={single(params.transmission)}>
                  <option value="">Any transmission</option>
                  {options.transmissions.map((transmission) => (
                    <option key={transmission} value={transmission}>
                      {transmission}
                    </option>
                  ))}
                </select>
              </FilterField>
              <FilterField label="Body style">
                <select name="bodyType" defaultValue={single(params.bodyType)}>
                  <option value="">Any body style</option>
                  {filters.bodyTypes?.map((body) => <option key={body}>{body}</option>)}
                </select>
              </FilterField>
              <FilterField label="Fuel type">
                <select name="fuelType" defaultValue={single(params.fuelType)}>
                  <option value="">Any fuel type</option>
                  {options.fuelTypes.map((fuelType) => (
                    <option key={fuelType} value={fuelType}>
                      {fuelType}
                    </option>
                  ))}
                </select>
              </FilterField>
            </div>
          </fieldset>

          <fieldset className="filter-group">
            <legend>Price and mileage</legend>
            <p>Use a minimum, maximum, or both.</p>
            <div className="filter-group-grid">
              <FilterField label="Price from (€)">
                <input
                  name="priceMin"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  defaultValue={single(params.priceMin)}
                  {...validationProps("priceMin")}
                />
              </FilterField>
              <FilterField label="Price to (€)">
                <input
                  name="priceMax"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  defaultValue={single(params.priceMax)}
                  {...validationProps("priceMax")}
                />
              </FilterField>
              <FilterField label="Mileage from (km)">
                <input
                  name="mileageMin"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  defaultValue={single(params.mileageMin)}
                  {...validationProps("mileageMin")}
                />
              </FilterField>
              <FilterField label="Mileage to (km)">
                <input
                  name="mileageMax"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  defaultValue={single(params.mileageMax)}
                  {...validationProps("mileageMax")}
                />
              </FilterField>
            </div>
          </fieldset>

          <fieldset className="filter-group">
            <legend>Seller and activity</legend>
            <p>Narrow by seller type or recent observations.</p>
            <div className="filter-group-grid">
              <FilterField label="Seller">
                <select name="sellerType" defaultValue={single(params.sellerType)}>
                  <option value="">Any seller</option>
                  {filters.sellerTypes.map((sellerType) => (
                    <option key={sellerType} value={sellerType}>
                      {sellerType}
                    </option>
                  ))}
                </select>
              </FilterField>
              <FilterField label="Recent activity">
                <select name="activity" defaultValue={single(params.activity)}><option value="">Any activity</option><option value="firstObserved">First observed in the latest 7 days</option><option value="priceReduced">Price reduced in the latest 7 days</option></select>
              </FilterField>
            </div>
          </fieldset>
        </div>
      </details>
      <div className="filter-actions">
        <button type="submit" disabled={isPending}>{isPending ? "Updating…" : variant === "analytics" ? "Research prices" : "Show listings"}</button>
        <span role="status" className="muted">{isPending ? "Updating the selected cars…" : ""}</span>
      </div>
    </form>
  );
}

function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label>
      <span>{label}</span>
      {children}
    </label>
  );
}

function countAdvancedFilters(params: PageSearchParams) {
  const keys = [
    "modelYearFrom",
    "modelYearTo",
    "priceMin",
    "priceMax",
    "mileageMin",
    "mileageMax",
    "fuelType",
    "transmission",
    "bodyType",
    "activity",
    "sellerType",
  ];
  return keys.filter((key) => {
    const value = single(params[key]);
    return value && value !== "all" && value !== "week";
  }).length;
}

function countSelectedFilters(params: PageSearchParams, variant: MarketFilterFormProps["variant"]) {
  const keys = [
    "make",
    "model",
    "modelYear",
    "availability",
    "modelYearFrom",
    "modelYearTo",
    "priceMin",
    "priceMax",
    "mileageMin",
    "mileageMax",
    "fuelType",
    "transmission",
    "bodyType",
    "activity",
    "sellerType",
    ...(variant === "analytics" ? ["from", "to", "interval"] : []),
  ];
  return keys.filter((key) => {
    const value = single(params[key]);
    return value && !(key === "availability" && value === "current") && value !== "week" && value !== "firstSeenDesc";
  }).length;
}

function validateFilterForm(form: HTMLFormElement, variant: MarketFilterFormProps["variant"]) {
  const result = urlFilterFor(variant).parse(formSearchParams(form));
  if (result.ok) {
    return null;
  }

  return {
    message: result.issues[0]?.message ?? "Check the filter values and try again.",
    fields: [...new Set(result.issues.flatMap((issue) => issue.path.map(String)))],
  };
}

function cleanFilterHref(event: FormEvent<HTMLFormElement>, action: string) {
  event.preventDefault();
  const variant = action === "/listings" ? "listings" : "analytics";
  const query = formSearchParams(event.currentTarget);
  const result = urlFilterFor(variant).parse(query);
  if (!result.ok) {
    return action;
  }
  const value = formatPageFilters(result.query).toString();
  return value ? `${action}?${value}` : action;
}

function formSearchParams(form: HTMLFormElement) {
  const query = new URLSearchParams();
  for (const [key, rawValue] of new FormData(form).entries()) {
    const value = String(rawValue).trim();
    if (value) {
      query.set(key, value);
    }
  }
  return query;
}

function urlFilterFor(variant: MarketFilterFormProps["variant"]) {
  return variant === "listings" ? listingSearchUrlFilter : analysisQueryUrlFilter;
}
