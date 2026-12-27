const paths = {
  market: "M3 19h18M4 14l5-5 4 3 7-8m-6 0h6v6",
  cars: "M4 11l2-6h12l2 6M3 12l1-1h16l1 1v6H3zM5 18v2m14-2v2M6 14h2m8 0h2",
  chart: "M4 4v16h16M8 16v-5m5 5V5m5 11V8",
  bookmark: "M5 4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17l-7-5-7 5z",
  compare: "M4 6h16l-4-4M20 18H4l4 4M4 10V6m16 8v4",
  info: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 16v-5m0-4v.5",
  moon: "M20.8 14.5A9 9 0 0 1 9.5 3.2a9 9 0 1 0 11.3 11.3Z",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5M18.5 18.5 20 20M4 20l1.5-1.5m13-13L20 4",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6",
  filters: "M3 6h5m4 0h9M3 17h9m4 0h5M8 3v6h4V3zm4 11v6h4v-6z",
  link: "M10 6l2-2a5.7 5.7 0 0 1 8 8l-3 3m-3 3-2 2a5.7 5.7 0 1 1-8-8l3-3m1 7 8-8",
  down: "m6 9 6 6 6-6",
  up: "m6 15 6-6 6 6",
  back: "m15 6-6 6 6 6",
  next: "m9 6 6 6-6 6",
  external: "M7 17 17 7M9 7h8v8",
  close: "M6 6l12 12M6 18 18 6",
  // Fuel and gearbox
  pump: "M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M2 21h14M7 7h4v4H7zM14 12h2a2 2 0 0 1 2 2v2.5a1.5 1.5 0 0 0 3 0V9l-3-3",
  drop: "M12 3c3 4 6 7 6 11a6 6 0 1 1-12 0c0-4 3-7 6-11ZM9 14a3 3 0 0 0 3 3",
  bolt: "M13 2 5 14h6l-1 8 8-12h-6z",
  plug: "M9 3v5m6-5v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4",
  gas: "M8 8h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2ZM10 8V5h4v3M9 3h6",
  automatic: "M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM10 11V7h2.5a1.5 1.5 0 0 1 0 3H10M10 14v3m4-3v3",
  manual: "M5 5v14M12 5v14M19 5v7H5M5 3v.01M12 3v.01M19 3v.01M5 21v.01M12 21v.01",
  // Body styles, seen from the side
  sedan: "M4.5 16H2v-3l4-1 3-4h6l3.5 4 3.5 1v3h-2.5M8.5 16h7M4.5 16a2 2 0 1 0 4 0 2 2 0 1 0-4 0M15.5 16a2 2 0 1 0 4 0 2 2 0 1 0-4 0M6 12h12.5",
  wagon: "M4.5 16H2V8h12l4.5 4 3.5 1v3h-2.5M8.5 16h7M4.5 16a2 2 0 1 0 4 0 2 2 0 1 0-4 0M15.5 16a2 2 0 1 0 4 0 2 2 0 1 0-4 0M2 12h16.5M9 8v4",
  hatchback: "M5.5 16H3v-4l3-4h8l4 4 3 1v3h-2.5M9.5 16h5M5.5 16a2 2 0 1 0 4 0 2 2 0 1 0-4 0M14.5 16a2 2 0 1 0 4 0 2 2 0 1 0-4 0M3 12h15",
  suv: "M4 16H2V6h12l4 5 4 1v4h-2M9 16h6M4 16a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M15 16a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M2 11h16M9 6v5",
  mpv: "M4.5 17H2V6h10l7 6 3 1v4h-2.5M8.5 17h7M4.5 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0M15.5 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0M2 12h17M7 6v6m5-6v6",
  coupe: "M4.5 16H2v-3l7-4.5h4l5.5 4 3.5 1V16h-2.5M8.5 16h7M4.5 16a2 2 0 1 0 4 0 2 2 0 1 0-4 0M15.5 16a2 2 0 1 0 4 0 2 2 0 1 0-4 0M8 12.5h10",
  convertible: "M4.5 16H2v-4h10l2.5-4M14 12h4.5l3.5 1v3h-2.5M8.5 16h7M4.5 16a2 2 0 1 0 4 0 2 2 0 1 0-4 0M15.5 16a2 2 0 1 0 4 0 2 2 0 1 0-4 0M12 12h3",
  pickup: "M4.5 16H2v-4h8V7h5l3.5 5 3.5 1v3h-2.5M8.5 16h7M4.5 16a2 2 0 1 0 4 0 2 2 0 1 0-4 0M15.5 16a2 2 0 1 0 4 0 2 2 0 1 0-4 0M10 12h8.5",
  van: "M4.5 17H2V5h13l4.5 6 2.5 1v5h-2.5M8.5 17h7M4.5 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0M15.5 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0M14 11h5.5M14 5v6",
};

export type IconName = keyof typeof paths;

export function Icon({ name }: { name: IconName }) {
  return <svg className="icon" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}
