"use client";

import Link from "next/link";
import { useState } from "react";
import type { ResearchResponse } from "@/lib/api";
import { formatCurrency, formatKm, formatNumber } from "@/lib/format";
import { researchHref } from "@/lib/research-navigation";
import { GaugeMark, PriceGauge } from "../price-gauge";
import type { WebSearchParams } from "@/lib/url-filter-navigation";

export function YearMileage({ rows, params }: { rows: ResearchResponse["yearMileage"]; params: WebSearchParams }) {
  const years = [...new Set(rows.map((row) => row.year))].sort((a, b) => b - a);
  // Start from the year with the most prices; the newest often has only a few.
  const prices = (year: number) => rows.reduce((total, row) => total + (row.year === year ? row.count : 0), 0);
  const [year, setYear] = useState(() => years.toSorted((a, b) => prices(b) - prices(a))[0]);
  if (!years.length) return null;
  const selected = years.includes(year) ? year : years[0];
  const matches = rows.filter((row) => row.year === selected);
  const highest = Math.max(...matches.map((row) => row.p75 ?? 0), 1);
  return (
    <section className="section year-mileage">
      <div className="results-heading">
        <h3>Median by mileage</h3>
        <label>
          Model year
          <select value={selected} onChange={(event) => setYear(Number(event.target.value))}>
            {years.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="table-scroll" role="region" aria-label="Prices by model year and mileage" tabIndex={0}>
        <table className="data-table">
          <thead>
            <tr>
              <th>Mileage</th>
              <th><GaugeMark of="median" />Median</th>
              <th><GaugeMark of="range" />Middle 50%</th>
              <th>Prices</th>
            </tr>
          </thead>
          <tbody>
            {matches.map((row) => {
              const mileageMin = Math.max(row.mileageFrom, Number(params.mileageMin || 0));
              const mileageMax = Math.min(2000000, row.mileageFrom + 24999, Number(params.mileageMax || Infinity));
              return (
                <tr key={row.mileageFrom}>
                  <td>
                    <Link
                      prefetch={false}
                      href={researchHref(params, {
                        modelYear: selected,
                        modelYearFrom: undefined,
                        modelYearTo: undefined,
                        mileageMin,
                        mileageMax,
                      })}
                    >
                      {formatNumber(mileageMin)}–{formatKm(mileageMax)}
                    </Link>
                  </td>
                  <td>
                    <b>{formatCurrency(row.median)}</b>
                  </td>
                  <td>
                    {formatCurrency(row.p25)}–{formatCurrency(row.p75)}
                    <PriceGauge p25={row.p25} median={row.median} p75={row.p75} to={highest} />
                  </td>
                  <td>
                    {formatNumber(row.count)}
                    {row.count < 5 ? " · small sample" : ""}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
