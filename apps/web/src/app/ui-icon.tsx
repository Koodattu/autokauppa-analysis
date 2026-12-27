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
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg className="icon" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}
