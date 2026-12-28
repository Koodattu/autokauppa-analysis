"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { flushSync } from "react-dom";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { analysisQueryUrlFilter, listingSearchUrlFilter } from "@nettiauto/schemas";
import type { FilterMetadata } from "@/lib/api";
import { formatPageFilters, singleSearchParam as single, type WebSearchParams } from "@/lib/url-filter-navigation";
import { selectedFilterLabels } from "@/lib/market-scope";
import { SearchPicker } from "./search-picker";
import { Icon } from "./ui-icon";

async function fetchOptions(make: string, request: AbortController): Promise<FilterMetadata> {
  const query = new URLSearchParams(make ? { make } : {});
  const response = await fetch((process.env.NEXT_PUBLIC_API_BASE_PATH ?? "/api") + "/filters?" + query, {
    signal: AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]),
  });
  if (!response.ok) throw new Error("Model options request failed.");
  return response.json();
}

export type PageSearchParams = WebSearchParams;

type MarketFilterFormProps = {
  action: "/" | "/analyze" | "/listings";
  filters: FilterMetadata;
  params: PageSearchParams;
  variant: "analytics" | "listings";
  comparisonBase?: string;
  rememberSearch?: boolean;
  resultAnchor?: "primary-research" | "comparison-research" | "listing-results";
};

export function MarketFilterForm({
  action,
  filters,
  params,
  variant,
  comparisonBase,
  resultAnchor,
  rememberSearch,
}: MarketFilterFormProps) {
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
  // A restored home search starts with the unfiltered catalog.
  const restore = Boolean(rememberSearch && initialMake);
  useEffect(() => {
    if (!restore) return;
    const controller = new AbortController();
    fetchOptions(initialMake, controller)
      .then((metadata) => {
        if (!controller.signal.aborted) setOptions(metadata);
      })
      .catch(() => {
        if (!controller.signal.aborted) setModelsError("Models unavailable.");
      });
    modelRequest.current = controller;
    return () => controller.abort();
  }, [restore, initialMake]);
  const hiddenFilters = hiddenFilterLabels(params, variant);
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
  const resetHref = rememberSearch
    ? "/"
    : (resetParams.size ? `${action}?${resetParams}` : action) + (resultAnchor ? `#${resultAnchor}` : "");
  const [expanded, setExpanded] = useState(false);
  const validationProps = (name: string) =>
    invalidFields.includes(name) || (name === "modelYear" && invalidFields.includes("modelYearFrom"))
      ? { "aria-invalid": true as const, "aria-describedby": `${formId}-validation` }
      : {};

  async function selectMake(make: string) {
    modelRequest.current?.abort();
    const request = new AbortController();
    modelRequest.current = request;
    setSelectedMake(make);
    if (make !== selectedMake) setSelectedModel("");
    setModelsError("");
    setModelStatus(make ? `Loading models for ${make}.` : "");

    if (make === (rememberSearch ? "" : initialMake)) {
      setOptions(filters);
      setModelsLoading(false);
      setModelStatus(make ? `${filters.models.length} models available for ${make}.` : "");
      return;
    }

    setModelsLoading(true);
    try {
      const metadata = await fetchOptions(make, request);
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

  const numberField = (name: string, label: string, decimals = false) => (
    <FilterField label={label}>
      <input
        name={name}
        type="number"
        inputMode={decimals ? "decimal" : "numeric"}
        step={decimals ? "0.1" : undefined}
        min="0"
        placeholder="Any"
        defaultValue={single(params[name])}
        {...validationProps(name)}
      />
    </FilterField>
  );
  const engineSize = (
    <>
      {numberField("engineSizeMin", "Engine from (l)", true)}
      {numberField("engineSizeMax", "Engine to (l)", true)}
    </>
  );
  const availability = (
    <FilterField label="Availability">
      <select
        name="availability"
        defaultValue={single(params.availability) || (variant === "analytics" ? "all" : "current")}
      >
        <option value="all">Current + sold</option>
        <option value="current">Current</option>
        <option value="sold">Marked sold</option>
      </select>
    </FilterField>
  );

  return (
    <form
      className="market-form"
      action={action}
      method="get"
      noValidate
      aria-label={
        comparisonBase !== undefined
          ? "Comparison research filters"
          : action === "/analyze"
            ? "Primary research filters"
            : "Listing filters"
      }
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
        event.preventDefault();
        const result = parseFilterForm(event.currentTarget, variant);
        if (!result.ok) {
          const validation = result.error;
          setFormError(validation.message);
          setInvalidFields(validation.fields);
          const firstInvalidField = event.currentTarget.elements.namedItem(
            validation.fields[0] === "modelYearFrom" ? "modelYear" : validation.fields[0],
          );
          if (firstInvalidField instanceof HTMLElement) {
            if (firstInvalidField.closest(".extra-fields")) flushSync(() => setExpanded(true));
            firstInvalidField.focus();
          }
          return;
        }
        setFormError("");
        setInvalidFields([]);
        const next = formatPageFilters(result.query);
        let href;
        if (comparisonBase !== undefined) {
          const base = new URLSearchParams(comparisonBase);
          for (const key of [...base.keys()]) if (key.startsWith("compare")) base.delete(key);
          for (const [key, value] of next) {
            base.set(`compare${key[0].toUpperCase()}${key.slice(1)}`, value);
          }
          base.set("comparing", "1");
          href = `/analyze?${base}`;
        } else {
          for (const [key, value] of Object.entries(params)) {
            if (key.startsWith("compar") && typeof value === "string") next.set(key, value);
          }
          href = `${action}?${next}`;
        }
        if (rememberSearch) {
          window.history.replaceState({ ...window.history.state, marketSearch: next.toString() }, "");
        }
        startTransition(() => router.push(href + (resultAnchor ? `#${resultAnchor}` : "")));
      }}
    >
      <div className="criteria">
        <SearchPicker
          label="Make"
          name="make"
          value={selectedMake}
          choices={filters.makes}
          placeholder="All makes"
          onChange={selectMake}
        />
        <SearchPicker
          label="Model"
          name="model"
          value={selectedModel}
          choices={modelsLoading || modelsError ? [] : options.models}
          placeholder={modelsLoading ? "Loading…" : selectedMake ? "All models" : "Choose a make first"}
          disabled={!selectedMake || modelsLoading || Boolean(modelsError)}
          onChange={setSelectedModel}
        />
        <div className="field-pair">
          <FilterField label="Year from">
            <input
              name="modelYear"
              type="number"
              inputMode="numeric"
              min={options.yearRange.min ?? 1886}
              max={2100}
              defaultValue={single(params.modelYear) || single(params.modelYearFrom)}
              placeholder="Any"
              {...validationProps("modelYear")}
            />
          </FilterField>
          <FilterField label="Year to">
            <input
              name="modelYearTo"
              type="number"
              inputMode="numeric"
              min={1886}
              max={2100}
              defaultValue={single(params.modelYear) || single(params.modelYearTo)}
              placeholder="Any"
              {...validationProps("modelYearTo")}
            />
          </FilterField>
        </div>
        {variant === "listings" ? (
          <>
            <div className="field-pair">
              {numberField("priceMin", "Min €")}
              {numberField("priceMax", "Max €")}
            </div>
            <div className="field-pair">
              {numberField("mileageMin", "Min km")}
              {numberField("mileageMax", "Max km")}
            </div>
            <input type="hidden" name="sort" value={single(params.sort) || "firstSeenDesc"} />
          </>
        ) : (
          availability
        )}
      </div>
      <div id={formId + "-extra"} className={expanded ? "extra-fields" : "extra-fields collapsed"}>
        {variant === "listings" ? (
          <>
            {engineSize}
            {availability}
          </>
        ) : (
          <>
            {numberField("priceMin", "Min €")}
            {numberField("priceMax", "Max €")}
            {numberField("mileageMin", "Min km")}
            {numberField("mileageMax", "Max km")}
            {engineSize}
          </>
        )}
        {(
          [
            ["fuelType", "Fuel", options.fuelTypes],
            ["transmission", "Transmission", options.transmissions],
            ["bodyType", "Body style", filters.bodyTypes ?? []],
            ["sellerType", "Seller", filters.sellerTypes],
          ] as const
        ).map(([name, label, values]) => (
          <FilterField key={name} label={label}>
            <select name={name} defaultValue={single(params[name])}>
              <option value="">All</option>
              {single(params[name]) && !values.includes(single(params[name])) && (
                <option>{single(params[name])}</option>
              )}
              {values.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </FilterField>
        ))}
        <FilterField label="Last 7 days">
          <select name="activity" defaultValue={single(params.activity)}>
            <option value="">Any activity</option>
            <option value="firstObserved">First seen</option>
            <option value="priceReduced">Price cut</option>
          </select>
        </FilterField>
        {variant === "analytics" && (
          <>
            <FilterField label="Observed from">
              <input name="from" type="date" defaultValue={single(params.from)} {...validationProps("from")} />
            </FilterField>
            <FilterField label="Observed to">
              <input name="to" type="date" defaultValue={single(params.to)} {...validationProps("to")} />
            </FilterField>
            <FilterField label="Interval">
              <select name="interval" defaultValue={single(params.interval) || "week"}>
                <option value="day">Daily</option>
                <option value="week">Weekly</option>
                <option value="month">Monthly</option>
              </select>
            </FilterField>
          </>
        )}
      </div>
      <div role="status" className={modelsError ? "filter-error" : "sr-only"}>
        {modelsError || modelStatus}
        {modelsError && (
          <button type="button" onClick={() => void selectMake(selectedMake)}>
            Retry
          </button>
        )}
      </div>
      {formError && (
        <p className="filter-error" id={formId + "-validation"} role="alert">
          {formError}
        </p>
      )}
      {hiddenFilters.length > 0 && (
        <div className="applied-filters">
          {hiddenFilters.map((label) => (
            <span key={label}>{label}</span>
          ))}
        </div>
      )}
      <div className="form-actions">
        <button type="submit" disabled={isPending}>
          <Icon name={variant === "analytics" ? "chart" : "search"} />
          {isPending ? "Updating…" : variant === "analytics" ? "Research prices" : "Show listings"}
        </button>
        <button
          type="button"
          className="secondary-button"
          aria-expanded={expanded}
          aria-controls={formId + "-extra"}
          onClick={() => setExpanded(!expanded)}
        >
          <Icon name="filters" />
          More filters{hiddenFilters.length ? ` (${hiddenFilters.length})` : ""}
        </button>
        {selectedCount > 0 && (
          <Link
            className="filter-reset"
            href={resetHref}
            onClick={
              rememberSearch
                ? (event) => {
                    event.preventDefault();
                    window.history.replaceState({ ...window.history.state, marketSearch: undefined }, "");
                    window.dispatchEvent(new Event("market-reset"));
                  }
                : undefined
            }
          >
            Reset {selectedCount} {selectedCount === 1 ? "filter" : "filters"}
          </Link>
        )}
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

const PRIMARY_FILTERS: Record<MarketFilterFormProps["variant"], string[]> = {
  analytics: ["make", "model", "modelYear", "modelYearFrom", "modelYearTo", "availability"],
  listings: ["make", "model", "modelYear", "modelYearFrom", "modelYearTo", "priceMin", "priceMax", "mileageMin", "mileageMax", "sort"],
};
const DEFAULT_FILTERS: Record<string, string> = { availability: "current", interval: "month" };

/** Applied filters whose fields sit behind More filters, so a collapsed form still shows its scope. */
function hiddenFilterLabels(params: PageSearchParams, variant: MarketFilterFormProps["variant"]) {
  const hidden = Object.entries(params).filter(
    ([key, value]) => !PRIMARY_FILTERS[variant].includes(key) && DEFAULT_FILTERS[key] !== value,
  );
  return selectedFilterLabels(Object.fromEntries(hidden), variant);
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
    "engineSizeMin",
    "engineSizeMax",
    "activity",
    "sellerType",
    ...(variant === "analytics" ? ["from", "to", "interval"] : []),
  ];
  return keys.filter((key) => {
    const value = single(params[key]);
    if (key === "interval") return value && value !== "month";
    return value && !(key === "availability" && value === (variant === "analytics" ? "all" : "current"));
  }).length;
}

function parseFilterForm(form: HTMLFormElement, variant: MarketFilterFormProps["variant"]) {
  // A range may start before the first known model year. Validate against
  // the supported year bounds, not the earliest listing for this make.
  for (const field of form.querySelectorAll("input")) {
    if (field.validity.badInput)
      return { ok: false as const, error: { fields: [field.name], message: field.validationMessage } };
  }
  const result = urlFilterFor(variant).parse(formSearchParams(form));
  if (result.ok) return result;
  return {
    ok: false as const,
    error: {
      message: result.issues[0]?.message ?? "Check the filter values and try again.",
      fields: [...new Set(result.issues.flatMap((issue) => issue.path.map(String)))],
    },
  };
}

function formSearchParams(form: HTMLFormElement) {
  const query = new URLSearchParams();
  for (const [key, rawValue] of new FormData(form).entries()) {
    const value = String(rawValue).trim();
    if (value) {
      query.set(key, value);
    }
  }
  // A single year in an old link populates both ends of the visible range.
  const start = query.get("modelYear");
  if (start && start === query.get("modelYearTo")) query.delete("modelYearTo");
  else if (start) {
    query.set("modelYearFrom", start);
    query.delete("modelYear");
  }
  return query;
}

function urlFilterFor(variant: MarketFilterFormProps["variant"]) {
  return variant === "listings" ? listingSearchUrlFilter : analysisQueryUrlFilter;
}
