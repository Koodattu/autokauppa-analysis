---
version: "alpha"
name: "Nettiauto Analytics"
description: "A market-analysis workspace that fills the window with vehicle prices and colors what is cheap and what is dear."
colors:
  brand: "#173a94"
  primary: "#1f52d6"
  primary-hover: "#1a45b6"
  primary-strong: "#1a45b6"
  primary-soft: "#dfe8ff"
  sticker: "#ffd60a"
  on-sticker: "#1a1600"
  cheaper: "#14a08d"
  dearer: "#c2183f"
  background: "#eaeff8"
  surface: "#ffffff"
  ink: "#111a30"
  muted: "#4c5872"
  soft: "#e0e8f6"
  line: "rgb(30 50 110 / 14%)"
  control-border: "#7382a1"
  warning: "#8a4b0c"
  warning-soft: "#f8ecdb"
  danger: "#b3261e"
  danger-soft: "#fae8e6"
  chart-asking: "#1f5ae0"
  chart-sold: "#b8500a"
  chart-first-sold: "#c4349b"
  gauge-range: "#6b7ba3"
  gauge-track: "#d7dff0"
typography:
  lead-figure:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "36px"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  display:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.01em"
  figure:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1.3
  headline:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  control:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1
  small:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
rounded:
  small: "4px"
  control: "8px"
  panel: "10px"
spacing:
  micro: "4px"
  small: "8px"
  medium: "12px"
  large: "16px"
  pane: "14px 16px"
  page: "20px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "36px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.surface}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "36px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "4px 10px"
    height: "36px"
  panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    padding: "14px 16px"
  badge-default:
    backgroundColor: "{colors.soft}"
    textColor: "{colors.ink}"
    typography: "{typography.small}"
    rounded: "{rounded.small}"
    padding: "0 8px"
    height: "24px"
  sticker:
    backgroundColor: "{colors.sticker}"
    textColor: "{colors.on-sticker}"
    typography: "{typography.lead-figure}"
    rounded: "{rounded.control}"
  nav-active:
    textColor: "{colors.surface}"
    typography: "{typography.control}"
    padding: "0 12px"
---

# Design System: Nettiauto Analytics

## Overview

**Creative North Star: "The Forecourt Price Board"**

People come to find out what a car is worth. Every page answers with prices first and uses the whole window to do it: filters in a fixed column on the left, results across everything that remains. The world is the Finnish registration plate and the used-car forecourt: a plate-blue header, a yellow windscreen sticker for the price that matters, and one color scale that says cheaper or dearer.

Density is a feature. More data on screen beats more space around it, as long as each pane answers one question and the eye can find its heading. Text that only explains the interface or hedges a result does not go on the page; definitions and limits live in the Data guide.

**Market is every car, Research is one car.** Market answers how the market is doing and leads onward by car, budget, year, feature or price cut. Research without a car offers models and makes to choose from; with a make it lists that make's models; with a model it shows price against mileage. Neither page repeats the other's job.

Desktop and mobile are equally real. The reference screen is 1920 × 1080: the page is at most 1920px wide with 20px margins, and the key figures, the price chart and the top models fit its first screen. From 1101px the filter column is 272px wide and shows every filter, except on Market, where it holds the short search and the budgets. Panes sit on a 12-column grid that follows the width of the results area (760px, 1040px and 1400px), not the window. Below 1101px the filters move above the results and the less common ones sit behind More filters. Motion is brief state feedback, normally 150ms, with reduced-motion preferences honored globally.

**Key Characteristics:**

- Prices first, and no side margins on a wide screen.
- Each pane answers one question, with its heading and its controls on one line.
- One color scale for cheaper and dearer, everywhere.
- One yellow price per answer.
- A continuous path from the whole market to a single listing.

## Colors

Surfaces are cool blue-white or navy. Strong color belongs to the header, the price sticker, the price scale and the chart series.

### Brand and action

- **Plate Blue** (#173a94, dark #142b6b): The header band.
- **Action Blue** (#1f52d6, dark #3f6ce6): The primary action, the current selection and focus.
- **Plate Wash** (#dfe8ff, dark #223363): Selected items and filters that narrow the results.
- **Sticker Yellow** (#ffd60a in both themes): The one price a page answers with, that car's dot on a gauge, the logo and Check price in the header. Text on it is #1a1600.

### Price scale

- **Cheaper** (#14a08d, dark #1fb09c) and **Dearer** (#c2183f, dark #d94a5f): Position against a median that is named beside it. Color strengthens up to 40% away; within 2% there is no color. The year and mileage table widens that scale to its own prices, with twice the median as strong as half of it.

### Chart series

- **Asking** (#1f5ae0, dark #5b93ff), **Sold archive** (#b8500a, dark #e07b2e), **First seen sold** (#c4349b, dark #e261b0). The median on sold listings uses the sold color as its background.

### Status

- **Caution** (#8a4b0c on #f8ecdb) and **Failure** (#b3261e on #fae8e6): Warnings, errors and destructive administration only.

### Surfaces

- **Page** (#eaeff8, dark #0d1322), **Pane** (#ffffff, dark #161e33), **Soft** (#e0e8f6, dark #222d49).
- **Ink** (#111a30, dark #eef2fb) and **Muted** (#4c5872, dark #a7b3cd).
- **Control Border** (#7382a1, dark #66759a): Input edges, at least 3:1 against the pane.

### Public Implementation Tokens

The root theme follows the system until a visitor chooses light or dark mode. `globals.css` pairs each light color with its dark equivalent and owns tokens, base controls and administrative layout. `public.css` owns public layout and components. Components use the names, never literals: `--sticker`, `--on-sticker`, `--cheaper`, `--dearer`, `--on-sold`, `--public-chart-*`, `--gauge-track`, `--gauge-range`, `--row-hover` and `--public-border-control`. `lib/price-position.ts` decides the direction and strength of a price color.

### Named Rules

**The One Sticker Rule.** Yellow marks the main price. Do not use it for a second figure in the same answer, for decoration or for warnings.

**The Named Median Rule.** Teal and crimson always compare with something the page names ("vs all", "vs similar", "vs this car"). Never use them for good and bad.

**The More Than Hue Rule.** Every color is paired with a sign, a value, a shape or a position.

## Typography

**Font:** IBM Plex Sans, a variable font loaded through `next/font` and served from the site. The build downloads it from Google Fonts.

**Character:** Exact and plain-spoken. One family for everything, including figures.

### Hierarchy

- **Lead figure** (700, 36px; 32px in a row of figures): The sticker price.
- **Display** (600, 24px; 22px on phones): Page headings.
- **Figure** (600, 20px; 18px in a chart legend): Other key figures.
- **Headline** (600, 15px): Pane headings and car names.
- **Body** (400, 14px): Text, controls and tables. Prose stays within about 72 characters.
- **Small** (400, 13px): Labels, table headings and metadata. Axis values and matrix headings use 12px.

### Named Rules

**The One Voice Rule.** Use one sans family across the product. Hierarchy comes from size, weight and color, not from a display face.

**The Numbers Hold Still Rule.** Prices, counts, mileage, timestamps, and axis values always use tabular numerals so comparisons do not jitter.

## Elevation

A pane holds one answer and stands out by its surface color alone, with 12px between panes. Panes have no shadow and no border.

### Shadow Vocabulary

- **Surface Boundary** (`--shadow-border`): Administrative panels and secondary buttons.
- **Surface Hover** (`--shadow-border-hover`): Secondary buttons on hover.
- **Floating** (`0 0 0 1px` line plus `0 8px 24px` at 24% black): Menus, tooltips and the comparison tray.

### Named Rules

**The Structural Lift Rule.** Elevation explains containment or overlay state. If a shadow exists only to make a surface look expensive, remove it.

**The One Boundary Rule.** Do not combine a visible border or ring with a wide decorative drop shadow. Choose the boundary that communicates the state most clearly.

## Components

Components are dense, familiar, and precise. Their visual personality comes from consistent geometry, semantic color, and immediate state feedback rather than novelty.

### Buttons

- **Shape:** Compact rounded rectangle (8px), 36px high with a mouse and 44px on touch screens.
- **Primary:** Action Blue background, white text, and 500-weight type.
- **Hover / Focus / Active:** A darker blue on hover; a 3px blue focus outline with 2px offset; 150ms transitions on the shared `--ease` curve; a 0.98 pressed scale.
- **Secondary:** Pane surface with Ink and the Surface Boundary shadow; hover uses Surface Hover.
- **Disabled:** Neutral fill and text, no pointer action, and no pressed transform.

### Status Badges

- **Style:** Compact label with a 4px radius, 24px height and 13px sentence-case text, in administration too.
- **State:** Neutral for default/current; the caution and failure pairs for problems; every state retains a text label.

### Panes

- **Shape:** 10px radius, 14px by 16px padding, 12px on phones.
- **Head:** One line with the heading, then quiet context, then the pane's own controls at the right.
- **Placement:** Panes in a row fill the row and share its height. A pane that would leave a wide empty area belongs in a narrower column or shares its row. Long text runs in columns.
- **Never** add colored side stripes.

### Inputs / Fields

- **Style:** Pane-colored field, 1px neutral stroke, 8px radius, 36px high with a mouse and 44px on touch screens. A field that narrows the results is filled with Plate Wash. Selects and pickers share one chevron.
- **Focus:** Action Blue border plus a 3px translucent blue focus ring.
- **Error / Disabled:** Semantic text must explain failures; disabled fields use a neutral surface and retain legible labels. Placeholder copy must meet body-text contrast expectations.
- **Grouping:** On wide screens every filter is visible in the left column. On narrow screens, and while comparing two groups, Listings show make, model, years, price and mileage, and Research shows make, model, years and availability; the rest sit behind More filters, and hidden filters in use appear as labels. Sorting applies on change, stays beside the results and survives filter resets. Reset changes only the edited group. Applying returns to its result; evidence paging and listing returns stay at their source table.

### Navigation

- **Style:** Destinations sit in the plate-blue header, with a lighter fill for the active one. The header also holds a field for checking a listing by link or ID, the Data guide and the theme switch. Below 1321px the field becomes a link.
- **Responsive behavior:** Below 1101px the four destinations take their own row. The Data guide becomes an icon with an accessible name. Administrative navigation appears only inside the admin context and never in the public header.

### Key figures and tables

- **Key figures:** One row across the page. The sticker leads, the sold median follows in its series color, then the middle 50% with its gauge, then plain figures. Medians are the default; the average is optional in charts.
- **No filler:** No collection status, sample disclaimers or instructions on result pages. A price count beside a price is data and stays.
- **Year and mileage map** (`year-mileage.tsx`): Median price for each model year and 25,000 km band, colored on the price scale. Cells with fewer than five prices are faded.
- **Feature table** (`feature-table.tsx`): Fuel, transmission and body style in one table with the difference from the overall median. One model also gets its engine sizes, smallest first.
- **Car table** (`car-table.tsx`): Listings, research evidence and comparable cars share one table with one fact per column. A column nobody has data for is left out. A narrower table drops body style, transmission, location and last seen in that order, then becomes a list. Headings sort by price, year and mileage. Name the price type on a row only when asking and sold prices are mixed.
- **"vs similar":** The price against the median for the same model year and mileage band, only for one model without a price limit and with at least five prices.
- **Listing detail:** Photos, the price with its position, and the specifications share the first screen. Draw a history chart only when the price changed; otherwise say that it stayed the same.

### Price Gauge

The signature detail. `price-gauge.tsx` is the only way a price spread is drawn: the cheaper quarter, the middle 50% and the dearer quarter, a tick at the median, and a yellow dot for one car. It appears on Market, Research, listing pages and Check a listing. The matching symbol sits beside the label it explains. Gauges shown together share one scale.

### Icons

One line set in `ui-icon.tsx`, 18px with a 1.5 stroke, in the color of the text beside it. Never type an arrow or chevron as a character.

Fuel, transmission and body style rows start with a 24px symbol from the same set, so a row is found by shape. Makes use their logo in one ink (`make-logo.tsx`, files in `public/makes` from Simple Icons, CC0), or their initial when there is none. Always write the name beside a symbol or logo. Leave the logo out where every row has the same make.

### Data Visualizations

- **Series:** Asking, Sold archive and First seen sold keep their own color and marker everywhere. Price bands and scatter dots use the price scale. Sold prices are advertised prices, never described as confirmed transaction prices; the series names link to the Data guide.
- **Context:** Every chart carries a plain title, units, and price counts in its legend or table. Provide exact values in a table.
- **Interaction:** Values appear in a tooltip at the cursor, never elsewhere on the page. The history chart answers for every day: a recorded price with its price count, or a value on the drawn line marked as an estimate. Arrow keys step between recorded prices. The legend keeps the latest values.
- **Loading / Empty:** The price history of many cars is the slowest request, so it loads and fails in its own pane while the rest of the page is ready. Use skeletons for loading and explanatory empty states that help users adjust scope or understand missing evidence.
- **Comparison tables:** Keep two cars readable side by side on phones. Wider comparisons scroll inside a named, keyboard-focusable region with sticky detail labels. Reference and differences-only choices travel in the URL and through detail navigation. One-car and identical-field states explain what is shown.
- **Compared histories:** Show both groups with a shared euro scale, each group's own dates, interval and scope, and exact-value tables. Place charts beside each other when the results area allows it. Period drill-down edits only its group. Solid segments interpolate between observations. Use orange squares for the sold archive and magenta diamonds for first detections after the baseline. Only observed values get markers. Hollow markers indicate fewer than five prices. Independent dates remain visible.
- **Equipment:** Disclose an aligned table of recorded source labels, with Recorded/Not recorded cells. Differences-only hides shared equipment rows. Unrecorded never means absent; do not imply label synonyms have been normalized.
- **Continuing a comparison:** Opening a shared view is read-only. An explicit Choose more cars action carries that view into browser selection; saved cars and research views remain independent. Explain replacement of a different selection and stop navigation if persistence fails.
- **Refresh:** Keep previously loaded saved-car observations visible while refreshing or after a failure, with explicit state text and their observation dates. A successful response replaces them, including when a car is no longer available.
- **Evidence ordering:** Reuse the native listing-order form above each research evidence table. Each group keeps its own order and page; sorting resets only that group's page. Keep bounded CSV downloads and their scope beside the table. Evidence tables sit in a named keyboard-focusable region and become a list on narrow screens.
- **Budget ranges and returns:** Price-band labels show the inclusive whole-euro limits used by their drilldown links; the final band stays open. Saved and selected cars return to their originating workspace section, including comparison choices and recoverable error states.

## Do's and Don'ts

### Do:

- **Do** make the primary comparison or trend understandable before exposing secondary detail.
- **Do** use the full width of the window, and check wide screens for empty areas.
- **Do** give each pane one question and a heading that names it.
- **Do** pair color with labels, line styles, position, or table values so charts remain understandable without color perception.
- **Do** preserve the broad-to-specific path from market overview to make, model, segment, and underlying Listings.
- **Do** use semantic HTML, visible focus, adequate touch targets, reduced-motion handling, and chart summaries or data tables as the lightweight accessibility baseline.

### Don't:

- **Don't** introduce marketplace clutter and advertising or turn the product into a marketplace clone.
- **Don't** add text that explains the interface, hedges a result or repeats what the page shows.
- **Don't** use decorative SaaS-dashboard styling, gratuitous cards, glass effects, gradient text, or ornamental motion.
- **Don't** present a median from fewer than five prices like the others; fade it.
- **Don't** make statistical expertise a prerequisite for understanding a chart.
- **Don't** use colored side-stripe borders greater than 1px on notices, panes, or callouts.
- **Don't** pair a visible border or ring with a soft shadow wider than 8px on ordinary controls or panels.
- **Don't** repeat tiny uppercase tracked eyebrows above every section or use numbered markers as decorative scaffolding.
- **Don't** introduce new chart colors as one-off literals; assign a named semantic role and keep the same meaning across views.
