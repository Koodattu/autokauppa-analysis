"use client";

import Link from "next/link";
import { useState } from "react";
import type { ResearchResponse } from "@/lib/api";
import { formatCurrency, formatKm } from "@/lib/format";
import { researchHref } from "@/lib/research-navigation";
import type { WebSearchParams } from "@/lib/url-filter-navigation";

export function YearMileage({ rows, params }: { rows: ResearchResponse["yearMileage"]; params: WebSearchParams }) {
  const years = [...new Set(rows.map((row) => row.year))].sort((a, b) => b - a);
  const [year, setYear] = useState(years[0]);
  if (!years.length) return null;
  const selected = years.includes(year) ? year : years[0];
  const matches = rows.filter((row) => row.year === selected);
  const peak = Math.max(...matches.map((row) => row.median ?? 0), 1);
  return (
    <section className="panel year-mileage">
      <div className="trend-heading">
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
      <div className="chart-table-wrap" role="region" aria-label="Prices by model year and mileage" tabIndex={0}>
        <table className="chart-table">
          <thead>
            <tr>
              <th>Mileage</th>
              <th>Median</th>
              <th>Middle 50%</th>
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
                      {formatKm(mileageMin)} – {formatKm(mileageMax)}
                    </Link>
                  </td>
                  <td>
                    <b>{formatCurrency(row.median)}</b>
                    <span style={{ width: ((row.median ?? 0) / peak) * 100 + "%" }} />
                  </td>
                  <td>
                    {formatCurrency(row.p25)} – {formatCurrency(row.p75)}
                  </td>
                  <td>
                    {row.count}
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
