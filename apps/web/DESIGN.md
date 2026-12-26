---
version: "alpha"
name: "Nettiauto Analytics"
description: "A calm market-analysis workspace that turns observed vehicle listings into clear, trustworthy comparisons."
colors:
  primary: "#1d4fb8"
  primary-hover: "#163f96"
  primary-strong: "#17479e"
  primary-soft: "#e3eafa"
  background: "#f4f4f5"
  surface: "#ffffff"
  ink: "#18181a"
  muted: "#56565b"
  soft: "#e9e9eb"
  line: "rgb(24 24 26 / 12%)"
  control-border: "#85858b"
  warning: "#8a4b0c"
  warning-soft: "#f8ecdb"
  danger: "#b3261e"
  danger-soft: "#fae8e6"
  chart-asking: "#1d4fb8"
  chart-sold: "#ad5216"
  chart-first-sold: "#26766a"
  gauge-range: "#84848b"
  gauge-track: "#dcdcdf"
  chart-history-neutral: "#56565b"
  chart-grid: "rgb(24 24 26 / 12%)"
  chart-axis: "#56565b"
typography:
  lead-figure:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "40px"
    fontWeight: 500
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  display:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 500
    lineHeight: 1.15
    letterSpacing: "-0.01em"
  chapter:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 500
    lineHeight: 1.3
  headline:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 500
    lineHeight: 1.3
  body:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  control:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1
  small:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  small: "4px"
  control: "8px"
  panel: "12px"
spacing:
  micro: "4px"
  small: "8px"
  medium: "12px"
  large: "16px"
  panel: "20px"
  section: "32px"
  columns: "48px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.surface}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
    height: "44px"
  panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    padding: "20px"
  badge-default:
    backgroundColor: "{colors.soft}"
    textColor: "{colors.ink}"
    typography: "{typography.small}"
    rounded: "{rounded.small}"
    padding: "0 8px"
    height: "24px"
  nav-active:
    textColor: "{colors.ink}"
    typography: "{typography.control}"
    padding: "0 12px"
---

# Design System: Nettiauto Analytics

## Overview

**Creative North Star: "The Market Lens"**

The interface is a calm analytical workspace that brings a broad vehicle market into progressively sharper focus. Filters, charts, coverage signals, and Listings form one continuous investigation: start wide, narrow deliberately, understand the pattern, then inspect the evidence beneath it.

Information density is welcome when it earns its place. The world is the registration plate and the dashboard gauge: neutral graphite surfaces, off-white text, one plate blue, compact type, tabular numerals, and familiar controls so the interface disappears into the task. It rejects marketplace clutter and advertising, intimidating financial-terminal density, decorative SaaS-dashboard styling, and charts that hide uncertainty or demand statistical expertise.

Desktop and mobile are equally real product surfaces. Public pages use up to 1360px. Layout changes structurally at 1100px, 960px, 650px and 400px: two-column areas stack, the car table becomes a compact list, and controls remain reachable. Filters respond to their own width. Motion is brief state feedback, normally 150ms, with reduced-motion preferences honored globally.

**Key Characteristics:**

- Calm, trustworthy analysis rather than decorative dashboard theater.
- Dense but legible information with clear comparison paths.
- Visible freshness, Sample Size, completeness, and source context.
- Familiar controls and restrained state-driven motion.
- A continuous path from aggregate insight to underlying Listings.

## Colors

The palette is neutral graphite with one plate-blue accent and semantic colors reserved for coverage and failure states.

### Primary

- **Plate Blue** (#1d4fb8, dark #3f6fd8): The primary action, the current selection and focus.
- **Plate Blue, text** (#17479e, dark #8fb0f7): Selected text, the active tab line and, in dark mode, the asking-price series.
- **Plate Wash** (#e3eafa, dark #232c40): Background of a selected item only.

### Secondary

- **Coverage Amber** (#8a4b0c): Incomplete or cautionary coverage states.
- **Coverage Wash** (#f8ecdb): Background for warning states and observed-sold qualifications.
- **Observed-Sold Orange** (#ad5216): The sold-price chart series, kept distinct from asking-price blue.
- **Failure Red** (#b3261e): Errors and destructive operational states only.
- **Failure Wash** (#fae8e6): Error-state backgrounds with readable dark red text.

### Neutral

- **Data Canvas** (#f4f4f5, dark #141415): The page background and lowest visual layer.
- **Working Surface** (#ffffff, dark #1b1b1d): Panels, controls, active navigation, and overlays.
- **Market Ink** (#18181a, dark #ededee): Primary text and the darkest brand mark.
- **Quiet Grey** (#56565b, dark #a8a8ad): Supporting text, axes, timestamps, and metadata.
- **Soft Field** (#e9e9eb, dark #28282b): Secondary neutral layer for grouped controls and low-emphasis areas.
- **Structure Line** (text color at 12%): Dividers and structural boundaries.
- **Control Border** (#85858b, dark #6e6e74): Input edges, at least 3:1 against the panel in both themes.
- **History Grey** (#56565b, dark #a8a8ad): Neutral historical chart series.
- **Chart Grid** (text color at 12%): Low-contrast chart guides that never compete with data.

### Public Implementation Tokens

The root theme follows the system until a visitor chooses light or dark mode. The shared tokens in `globals.css` pair each light color with its dark equivalent. Use `--on-accent` for text on primary actions. The root theme owns semantic aliases for repeated interface and chart roles. Components consume these names rather than repeating literals: `--row-hover`, `--public-border-control`, `--public-chart-asking`, `--public-chart-sold`, `--public-chart-first-sold`, `--public-chart-history`, `--public-chart-grid`, `--public-chart-axis`, `--gauge-track`, and `--gauge-range`. `public.css` owns public layout and components; `globals.css` owns tokens, base controls and administrative layout.

### Named Rules

**The Plate Blue Rule.** Plate Blue identifies action, selection, or meaningful state. It is never ambient decoration and should remain visually scarce: one filled blue button per form, and links are underlined text in the surrounding color. Bars, dots and gauge bands are neutral grey.

**The Coverage Is Content Rule.** Warning and danger colors communicate data quality or failure, never visual variety. Every semantic color must be paired with explicit text or structure so meaning never depends on hue alone.

## Typography

**Font:** IBM Plex Sans, a variable font loaded through `next/font` and served from the site. The build downloads it from Google Fonts.

**Character:** Exact and plain-spoken. One family for everything, including figures.

### Hierarchy

Seven sizes: 40, 28, 24, 18, 15 and 13px, plus 16px for form fields on phones. Two weights: 400 and 500. Only the wordmark uses 600.

- **Lead figure** (500, 40px): The one price a page answers with.
- **Display** (500, 28px; 24px on phones): Page headings.
- **Chapter** (500, 24px): A group of sections, and the values above a chart.
- **Headline** (500, 18px; 15px for a subsection): Section headings and prices in lists.
- **Body** (400, 15px, line-height 1.5): Text, controls and tables. Prose stays within about 72 characters.
- **Small** (400, 13px): Field labels, table headings, axes and metadata. Always sentence case.

### Named Rules

**The One Voice Rule.** Use one sans family across the product. Hierarchy comes from size, color and spacing, not from heavier weights or a display face.

**The Numbers Hold Still Rule.** Prices, counts, mileage, timestamps, and axis values always use tabular numerals so comparisons do not jitter.

## Elevation

A panel holds controls or one answer: the filters, the price of a listing, an empty list. Everything else is a section on the page, separated by space and a hairline. Dark mode uses surface steps and hairlines instead of shadows.

### Shadow Vocabulary

- **Surface Boundary** (`--shadow-border`): Panels and secondary buttons.
- **Surface Hover** (`--shadow-border-hover`): Secondary buttons on hover.
- **Floating** (`0 0 0 1px` line plus `0 8px 24px` at 12–16% black): Menus, tooltips and the comparison tray.

### Named Rules

**The Structural Lift Rule.** Elevation explains containment or overlay state. If a shadow exists only to make a surface look expensive, remove it.

**The One Boundary Rule.** Do not combine a visible border or ring with a wide decorative drop shadow. Choose the boundary that communicates the state most clearly.

## Components

Components are dense, familiar, and precise. Their visual personality comes from consistent geometry, semantic color, and immediate state feedback rather than novelty.

### Buttons

- **Shape:** Compact rounded rectangle (8px) with a 44px minimum height and 16px horizontal padding.
- **Primary:** Plate Blue background, white text, and 500-weight type.
- **Hover / Focus / Active:** A darker blue on hover; a 3px blue focus outline with 2px offset; 150ms transitions on the shared `--ease` curve; a 0.98 pressed scale.
- **Secondary:** White Working Surface with Market Ink and the Surface Boundary shadow; hover uses Surface Hover.
- **Disabled:** Neutral fill and text, no pointer action, and no pressed transform.

### Status Badges

- **Style:** Compact label with a 4px radius, 24px height and 13px sentence-case text, in administration too.
- **State:** Neutral for default/current; Coverage Wash and Coverage Amber for caution; Failure Wash and Failure Red for error; every state retains a text label.

### Cards / Containers

- **Corner Style:** Gently curved working surfaces (12px).
- **Background:** White Working Surface on the Data Canvas.
- **Shadow Strategy:** Surface Boundary at rest; ordinary containers do not float higher.
- **Border:** Sections use a hairline above them, not a frame; never add colored side stripes as decoration.
- **Internal Padding:** 20px, 16px on phones, and 24px for login, page errors and empty lists. Snapshot values share one bounded strip instead of becoming separate cards.

### Inputs / Fields

- **Style:** White field, 1px neutral stroke, 8px radius, 44px minimum height, and 8px by 12px padding. Selects and pickers share one chevron.
- **Focus:** Plate Blue border plus a 3px translucent blue focus ring.
- **Error / Disabled:** Semantic text must explain failures; disabled fields use a neutral surface and retain legible labels. Placeholder copy must meet body-text contrast expectations.
- **Grouping:** The filter form stays visible above its results. Listings show make, model, years, price and maximum mileage; Research shows make, model, years and availability. Everything else, including observation dates, sits behind More filters. Applied filters that are hidden appear as labels beside Reset. Sorting applies on change, stays beside the results and survives filter resets. Reset changes only the edited group. Applying returns to its result; evidence paging and listing returns stay at their source table.

### Navigation

- **Style:** Text tabs on the header line, with an Plate Blue underline for the active destination. Check a listing and Data guide sit with the theme switch as tools, not destinations.
- **Responsive behavior:** Below 960px the four destinations take their own row. The Data guide becomes an icon with an accessible name. Administrative navigation appears only inside the admin context and never in the public header.

### Market Snapshot and Coverage

- **Snapshot:** Lead with one large median, followed by its supporting values in the same panel, not a grid of floating KPI cards. On Research the median comes before the chart. Charts and summaries default to the median; the average is optional.
- **Coverage:** Present completeness, freshness, Sample Size, included listing states, and observation basis as structured content with plain-language status. Never use a colored side stripe.
- **Listing density:** Coverage is one line above the results. Its status and explanation are always visible, for every completeness level; the facts open on request. Save view and Copy link sit in the page heading.
- **Car table:** Listings, research evidence and comparable cars share one table (`car-table.tsx`): photo and name, price, year, mileage, features, seller, actions. Name the price type on a row only when asking and sold prices are mixed.
- **Listing detail:** The price and its position among comparable cars come first. Draw a history chart only when the price changed; otherwise say that it stayed the same.
- **Interpretation:** A concise computed market signal may precede a trend chart, but it must state the observed window, latest sample, and a vehicle-mix caveat.

### Price Gauge

The signature detail. `price-gauge.tsx` is the only way a price spread is drawn: a track, the middle 50% shaded, a tick at the median, and a blue dot for one car. It appears on Market, Research, listing pages and Check a listing. The matching symbol sits beside the label it explains. Gauges shown together share one scale.

### Icons

One line set in `ui-icon.tsx`, 18px with a 1.5 stroke, in the color of the text beside it. Never type an arrow or chevron as a character.

### Data Visualizations

- **Series:** Asking price uses Plate Blue, prices shown on observed-sold listings use Observed-Sold Orange, and counts, distributions and neutral history use grey. Observed-sold values are listing evidence, never described as confirmed transaction prices. Do not encode two concepts with color alone.
- **Context:** Every chart carries a plain-language title, unit, time scope, Sample Size or coverage context where relevant, and an accessible summary or exact-data table when practical.
- **Interaction:** Tooltips reveal precise values without hiding the overall pattern. Legends sit near the data and wrap on narrow screens.
- **Loading / Empty:** Use skeletons for loading and explanatory empty states that help users adjust scope or understand missing evidence.
- **Comparison tables:** Keep two cars readable side by side on phones. Wider comparisons scroll inside a named, keyboard-focusable region with sticky detail labels. Reference and differences-only choices travel in the URL and through detail navigation. One-car and identical-field states explain what is shown.
- **Compared histories:** Show both groups with a shared euro scale, each group's own dates, interval and scope, and exact-value tables. Place charts beside each other above 960px and stack below it. Period drill-down edits only its group. Solid segments interpolate between observations. Use orange squares for the sold archive and green diamonds for first detections after the baseline. Only observed values get markers. Hollow markers indicate fewer than five prices. Independent dates remain visible.
- **Equipment:** Disclose an aligned table of recorded source labels, with Recorded/Not recorded cells. Differences-only hides shared equipment rows. Unrecorded never means absent; do not imply label synonyms have been normalized.
- **Continuing a comparison:** Opening a shared view is read-only. An explicit Choose more cars action carries that view into browser selection; saved cars and research views remain independent. Explain replacement of a different selection and stop navigation if persistence fails.
- **Refresh:** Keep previously loaded saved-car observations visible while refreshing or after a failure, with explicit state text and their observation dates. A successful response replaces them, including when a car is no longer available.
- **Evidence ordering:** Reuse the native listing-order form above each research evidence table. Each group keeps its own order and page; sorting resets only that group's page. Keep bounded CSV downloads and their scope beside the table. Evidence tables sit in a named keyboard-focusable region and become a list on narrow screens.
- **Budget ranges and returns:** Price-band labels show the inclusive whole-euro limits used by their drilldown links; the final band stays open. Saved and selected cars return to their originating workspace section, including comparison choices and recoverable error states.

## Do's and Don'ts

### Do:

- **Do** make the primary comparison or trend understandable before exposing secondary detail.
- **Do** keep freshness, Sample Size, completeness, and data source visible near the result they qualify.
- **Do** use Plate Blue for action, selection, or asking-price evidence—not decoration.
- **Do** pair color with labels, line styles, position, or table values so charts remain understandable without color perception.
- **Do** preserve the broad-to-specific path from market overview to make, model, segment, and underlying Listings.
- **Do** use semantic HTML, visible focus, adequate touch targets, reduced-motion handling, and chart summaries or data tables as the lightweight accessibility baseline.

### Don't:

- **Don't** introduce marketplace clutter and advertising or turn the product into a marketplace clone.
- **Don't** create intimidating financial-terminal density; progressive detail must keep the first reading approachable.
- **Don't** use decorative SaaS-dashboard styling, gratuitous cards, glass effects, gradient text, or ornamental motion.
- **Don't** hide uncertainty, omit coverage context, or make incomplete observations feel more authoritative than they are.
- **Don't** make statistical expertise a prerequisite for understanding a chart; explain the comparison in plain language.
- **Don't** use colored side-stripe borders greater than 1px on coverage, notices, cards, or callouts.
- **Don't** pair a visible border or ring with a soft shadow wider than 8px on ordinary controls or panels.
- **Don't** repeat tiny uppercase tracked eyebrows above every section or use numbered markers as decorative scaffolding.
- **Don't** introduce new chart colors as one-off literals; assign a named semantic role and keep the same meaning across views.
