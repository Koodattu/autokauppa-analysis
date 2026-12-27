import type { Metadata } from "next";
import { SiteHeader } from "../site-header";
import { AnalyticsChoice } from "./choice";

export const metadata: Metadata = { title: "Website privacy" };

export default function PrivacyPage() {
  return (
    <main className="shell public-shell">
      <SiteHeader />
      <article className="website-privacy">
        <h1>Website privacy</h1>
        <p>We use our own Rybbit server to estimate daily visitors, see which sections people use
          and check how quickly pages load and respond.</p>
        <section className="pane">
          <AnalyticsChoice />
          <p>Turning analytics off saves a preference in this browser until you clear site data or turn
            analytics back on. We also respect Do Not Track and Global Privacy Control.</p>
        </section>
        <h2>What we measure</h2>
        <p>We record page categories and performance timings. For example, we count visits to listing
          pages without sending listing IDs, pasted links, search filters or saved cars to Rybbit.
          We skip this page and admin pages.</p>
        <p>Rybbit uses your IP address and browser information to estimate your location, identify your
          device type and count visits with an identifier that changes daily. It can record an approximate
          city and browser details. It doesn’t store your IP address with visits.</p>
        <h2>How long we keep it</h2>
        <p>Visit records expire after 24 months. Backups can retain copies for another 30 days.
          We keep monthly totals indefinitely.</p>
        <p>For privacy questions or requests, email <a href="mailto:juha@ala-ranta.la">juha@ala-ranta.la</a>.</p>
      </article>
    </main>
  );
}
