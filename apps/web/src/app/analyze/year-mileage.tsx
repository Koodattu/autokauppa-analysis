"use client";

import Link from "next/link";
import { useState } from "react";
import type { ResearchResponse } from "@/lib/api";
import { formatCurrency, formatKm, formatNumber } from "@/lib/format";
import { priceDifference, priceTone } from "@/lib/price-position";
import { researchHref } from "@/lib/research-navigation";
import { ToneKey } from "../price-gauge";
import type { WebSearchParams } from "@/lib/url-filter-navigation";

const BAND_KM = 25_000;
const LAST_BAND_KM = 325_000;
const YEARS_SHOWN = 20;

/** Median price for every model year and mileage band, colored against the median of the whole selection. */
export function YearMileage({
  rows,
  params,
  median,
  heading: Heading = "h2",
}: {
  rows: ResearchResponse["yearMileage"];
  params: WebSearchParams;
  median: number | null;
  heading?: "h2" | "h3";
}) {
  const [showCounts, setShowCounts] = useState(false);
  const [allYears, setAllYears] = useState(false);
  const shown = rows.filter((row) => row.mileageFrom <= LAST_BAND_KM);
  const years = [...new Set(shown.map((row) => row.year))].sort((a, b) => b - a);
  if (!years.length) return null;
  const from = Math.min(...shown.map((row) => row.mileageFrom));
  const to = Math.max(...shown.map((row) => row.mileageFrom));
  const bands = Array.from({ length: (to - from) / BAND_KM + 1 }, (_, i) => from + i * BAND_KM);
  const cells = new Map(shown.map((row) => [`${row.year}/${row.mileageFrom}`, row]));
  const hiddenYears = allYears ? 0 : Math.max(0, years.length - YEARS_SHOWN);

  // A short table has room for the number of prices as well.
  const roomy = years.length <= 6;
  return (
    <section className={roomy ? "pane price-matrix roomy" : "pane price-matrix"}>
      <div className="pane-head">
        <Heading>Price by year and mileage</Heading>
        <ToneKey />
        <div className="switcher" role="group" aria-label="Table values">
          <button type="button" aria-pressed={!showCounts} onClick={() => setShowCounts(false)}>Median</button>
          <button type="button" aria-pressed={showCounts} onClick={() => setShowCounts(true)}>Listings</button>
        </div>
      </div>
      <div className="table-scroll" role="region" aria-label="Prices by model year and mileage" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">Year</th>
              {bands.map((band) => (
                <th key={band} scope="col" aria-label={`${formatNumber(band)} to ${formatKm(band + BAND_KM)}`}>
                  {band / 1000}–{(band + BAND_KM) / 1000}k
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {years.slice(0, years.length - hiddenYears).map((year) => (
              <tr key={year}>
                <th scope="row">{year}</th>
                {bands.map((band) => {
                  const cell = cells.get(`${year}/${band}`);
                  if (!cell) return <td key={band} />;
                  const mileageMin = Math.max(band, Number(params.mileageMin || 0));
                  const mileageMax = Math.min(band + BAND_KM - 1, Number(params.mileageMax || Infinity));
                  const tone = priceTone(priceDifference(cell.median, median));
                  return (
                    <td key={band}>
                      <Link
                        prefetch={false}
                        className={[tone.className, cell.count < 5 && "sparse"].filter(Boolean).join(" ") || undefined}
                        style={tone.style}
                        title={`${year}, ${formatNumber(mileageMin)}–${formatKm(mileageMax)}: median ${formatCurrency(cell.median)}, ${formatNumber(cell.count)} ${cell.count === 1 ? "price" : "prices"}`}
                        href={researchHref(params, {
                          modelYear: year,
                          modelYearFrom: undefined,
                          modelYearTo: undefined,
                          mileageMin,
                          mileageMax,
                        })}
                      >
                        {showCounts ? formatNumber(cell.count) : cell.median === null ? "–" : formatNumber(cell.median)}
                        {roomy && !showCounts && <small>{formatNumber(cell.count)} {cell.count === 1 ? "price" : "prices"}</small>}
                      </Link>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="pane-foot">
        <span>Faded: under 5 prices{shown.length < rows.length && `. Up to ${formatKm(LAST_BAND_KM + BAND_KM)}`}</span>
        {years.length > YEARS_SHOWN && (
          <button type="button" className="text-button" aria-expanded={allYears} onClick={() => setAllYears(!allYears)}>
            {allYears ? "Show newest years only" : `Show ${hiddenYears} older years`}
          </button>
        )}
      </div>
    </section>
  );
}
