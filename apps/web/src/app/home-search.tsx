"use client";

import { useSyncExternalStore } from "react";
import type { FilterMetadata } from "@/lib/api";
import { MarketFilterForm } from "./market-filter-form";

function subscribe(callback: () => void) {
  window.addEventListener("popstate", callback);
  window.addEventListener("market-reset", callback);
  return () => {
    window.removeEventListener("popstate", callback);
    window.removeEventListener("market-reset", callback);
  };
}
const snapshot = () => window.history.state?.marketSearch as string | undefined;

export function HomeSearch({ filters }: { filters: FilterMetadata }) {
  const saved = useSyncExternalStore(subscribe, snapshot, () => undefined);
  const params = saved ? Object.fromEntries(new URLSearchParams(saved)) : { availability: "all", interval: "month" };
  return (
    <MarketFilterForm
      key={saved ?? ""}
      action="/analyze"
      filters={filters}
      params={params}
      variant="analytics"
      resultAnchor="primary-research"
      rememberSearch
    />
  );
}
