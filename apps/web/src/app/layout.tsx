import type { Metadata } from "next";
import { IBM_Plex_Sans } from "next/font/google";
import { Suspense } from "react";
import { APP_LOCALE } from "@/lib/format";
import "./globals.css";
import "./public.css";
import { ComparisonTray } from "./saved-workspace";
import { WebsiteVisits } from "./website-visits";

const plex = IBM_Plex_Sans({ subsets: ["latin"], variable: "--font-plex" });

export const metadata: Metadata = {
  title: {
    default: "Nettiauto Analytics",
    template: "%s · Nettiauto Analytics",
  },
  description: "Price, mileage, and market analysis from observed Nettiauto listings.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang={APP_LOCALE} className={plex.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try{const t=localStorage.getItem('nettiauto-theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch{}` }} />
      </head>
      <body>
        {children}
        <Suspense fallback={null}><ComparisonTray /></Suspense>
        <footer className="site-footer"><a href="/privacy">Website privacy</a></footer>
        {process.env.WEBSITE_ANALYTICS === "on" && <Suspense fallback={null}><WebsiteVisits /></Suspense>}
      </body>
    </html>
  );
}
