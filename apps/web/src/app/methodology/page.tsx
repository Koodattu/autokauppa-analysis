import type { Metadata } from "next";
import { SiteHeader } from "../site-header";

export const metadata: Metadata = {
  title: "Data guide",
  description: "How Nettiauto Analytics collects and interprets vehicle listing data.",
};

export default function MethodologyPage() {
  return (
    <main className="shell public-shell">
      <SiteHeader active="methodology" />
      <div className="page-heading"><h1>Data guide</h1></div>
      <article className="methodology-content">
        <section className="pane">
          <div className="pane-head"><h2 id="sold">What do the two sold lines mean?</h2></div>
          <p><strong>Sold archive</strong> includes every matching priced listing in the last complete sold collection of each period. A car can appear in several periods.</p>
          <p><strong>First seen sold</strong> counts each listing once, at its first recorded sold price if available. The first complete collection sets the baseline. Later complete collections exclude cars already seen as sold, even in a partial collection. Detection can be weeks after a sale.</p>
          <p>Nettiauto placed the listing in its sold results. The price shown there is an advertised price. We cannot confirm a sale or its final price. A listing that disappears is not counted as sold.</p>
        </section>
        <section className="pane">
          <div className="pane-head"><h2>How are prices calculated?</h2></div>
          <p>The average is the sum of positive prices divided by their count. The median is the midpoint. The middle 50% spans the 25th to 75th percentiles.</p>
          <p>Charts separate asking prices and prices shown on sold listings. Breakdowns use all priced listings in your selection. Fewer than five prices is a small sample.</p>
          <p>Green means cheaper and red means dearer than the median. In a listing table, “vs similar” compares a price with the median for the same model year and 25,000 km mileage band, when that band has at least five prices.</p>
        </section>
        <section className="pane">
          <div className="pane-head"><h2>Why are there gaps?</h2></div>
          <p>Asking prices use the last complete collection for each search in the period. Current and sold listings can be collected on different days. Straight lines connect recorded prices, and the days between them are estimates. Gaps have no sample or price in the table.</p>
          <p>The percentage change compares the first and last available prices in the chart when each has at least five observations. A different mix of cars can move the average or median.</p>
        </section>
        <section className="pane">
          <div className="pane-head"><h2>Which dates matter?</h2></div>
          <p>Model year describes the car. Observation dates select when we saw it. With no dates, summaries use each listing’s latest details. A historical summary uses the last complete collections in the window and the listing details recorded by then.</p>
          <p>Seven-day activity ends at the latest current observation. First seen can include older listings. Price cuts compare recorded asking prices. Changes between visits may be missed.</p>
        </section>
        <section className="pane">
          <div className="pane-head"><h2>Which cars are comparable?</h2></div>
          <p>We exclude the selected car and match make, model and availability. Model years must be within one year. Mileage must be within 25,000 km or 20%, whichever is larger.</p>
          <p>Known fuel, transmission and body style must match. A missing value can widen the group. Condition, location and equipment can still affect prices.</p>
        </section>
        <section className="pane">
          <div className="pane-head"><h2>What can be missing?</h2></div>
          <p>Listings can be missed or have incomplete seller details, so the latest observations may cover only part of the market. Older observations may include details collected later. Price versus mileage shows a sample of up to 300 listings. Summaries use the full matching group.</p>
          <p>Saved cars and searches stay in this browser. Shared links retain your selection as the market changes.</p>
        </section>
      </article>
    </main>
  );
}
