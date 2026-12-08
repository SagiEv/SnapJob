<div align="center">
  <img src="icons/icon128.png" alt="SnapJob Logo" width="84" height="84" />
  <h1>SnapJob</h1>
  <p><strong>One-shortcut Chrome extension that extracts structured job postings from any career page straight to your clipboard as clean JSON or Excel-ready TSV.</strong></p>

  <p>
    <a href="https://github.com/SagiEv/SnapJob/actions/workflows/ci.yml"><img src="https://github.com/SagiEv/SnapJob/actions/workflows/ci.yml/badge.svg" alt="CI Status" /></a>
    <img src="https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome Manifest V3" />
    <img src="https://img.shields.io/badge/JavaScript-Vanilla%20ES-F7DF1E?style=flat-square&logo=javascript&logoColor=black" alt="Vanilla JavaScript" />
    <img src="https://img.shields.io/badge/Build-Zero%20Build%20Step-2EA44F?style=flat-square" alt="Zero Build Step" />
    <img src="https://img.shields.io/badge/Shortcut-Alt%2BShift%2BC-6366F1?style=flat-square" alt="Alt+Shift+C" />
    <img src="https://img.shields.io/badge/Tests-16%20Passing-10B981?style=flat-square" alt="16 Passing Tests" />
    <img src="https://img.shields.io/badge/Privacy-100%25%20Local-0EA5E9?style=flat-square" alt="100% Local" />
  </p>
</div>

---

## Overview

Job applications spread across LinkedIn, Workday, Greenhouse, Comeet, Eightfold, Lever, Shopify/WordPress career portals, and RTL Hebrew boards all structure their pages differently. **SnapJob** normalizes any job posting tab into clean **JSON** or **Excel/Sheets TSV** with a single keypress (`Alt+Shift+C`, customizable in Settings)—ready to paste into Excel, Google Sheets, Notion, job trackers, or AI resume & interview-prep workflows.

## Screenshots

<table>
  <tr>
    <td align="center" width="50%">
      <img src="screenshots/1.png" alt="Capture Any Job Description with Alt+Shift+C" width="100%" />
      <br />
      <sub><strong>1. Instant Capture</strong> — Press <code>Alt+Shift+C</code> on any job posting for instant clipboard copy &amp; toast confirmation.</sub>
    </td>
    <td align="center" width="50%">
      <img src="screenshots/2.png" alt="Inspect, Edit, and Copy as JSON" width="100%" />
      <br />
      <sub><strong>2. Inspect &amp; Edit Popup</strong> — Review or edit all 5 fields, preview output, and copy in one click.</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="screenshots/3.png" alt="Analyze Your Job Fit with AI" width="100%" />
      <br />
      <sub><strong>3. AI-Ready JSON</strong> — Paste clean structured JSON directly into ChatGPT, Claude, or Gemini for CV matching &amp; tailoring.</sub>
    </td>
    <td align="center" width="50%">
      <img src="screenshots/4.png" alt="Copy as TSV and Paste Directly into Excel" width="100%" />
      <br />
      <sub><strong>4. Excel &amp; Sheets TSV Mode</strong> — Paste directly into spreadsheets with or without column headers (multiline descriptions stay in one cell).</sub>
    </td>
  </tr>
</table>

<p align="center">
  <img src="screenshots/5.png" alt="Customizable Shortcut and JSON/TSV Settings Panel" width="76%" />
  <br />
  <sub><strong>5. One Shortcut, Two Formats</strong> — Customize your keyboard shortcut live across open tabs and persist your preferred JSON or TSV format in Settings.</sub>
</p>

## Features

- **Customizable Global Shortcut (default `Alt+Shift+C`)** — Works immediately after install without manual Chrome setup, using physical key detection (`e.code`) so it works across English and Hebrew (or other non-Latin) keyboard layouts. Rebind it anytime from the **⚙ Settings** panel and open tabs update live.
- **JSON & TSV (Excel / Google Sheets) Export** — Copy as pretty-printed `camelCase`/`Labels` JSON or switch to **TSV** to paste directly into Excel or Google Sheets (with an option to include or omit column headers when pasting into an existing table, and RFC-4180 quoting so multiline descriptions stay inside a single cell).
- **4-Layer Extraction Waterfall** — Combines dedicated ATS/job-board adapters, `schema.org/JobPosting` JSON-LD & Microdata, OpenGraph/page metadata, and a DOM heuristic fallback with per-field confidence scoring.
- **SPA & Embedded Iframe Aware** — Detects stale `<head>` JSON-LD on single-page apps (e.g., LinkedIn split-pane search, Workday) and scans embedded ATS iframes (`allFrames: true`), merging the best fields automatically.
- **Noise & Boilerplate Pruning** — Strips application forms, CV upload widgets, embedded form builders, share buttons, cookie banners, "All Jobs" links, privacy notices, copyright footers, and visually hidden `sr-only` / `ng-hide` text.
- **Clean Readable Descriptions** — Converts HTML headings, paragraphs, and nested/multiline `<li>` lists into crisp plain-text Markdown bullets (`- ...`) with canonicalized, tracking-free job URLs.
- **English & Hebrew (RTL) Support** — Handles English and Hebrew section headings, Israeli city/region names, work modes (`Remote`, `Hybrid`, `On-site`, `היברידי`, `מהבית`), and map-pin icon location chips.
- **Inspect & Edit Popup** — Click the toolbar icon to review, edit, switch key styles (`camelCase` vs. human-readable `Labels`), toggle pretty-printing, and re-copy.
- **Non-Intrusive Feedback** — Isolated Shadow DOM toast notification confirms every copy without clashing with host page CSS.
- **100% Local & Zero Build** — Pure vanilla JavaScript, no bundler, no `node_modules` inside the extension directory, and zero network requests or telemetry.

---

## Output Format

Pressing `Alt+Shift+C` copies clean, pretty-printed `camelCase` JSON by default:

```json
{
  "company": "Google",
  "roleTitle": "Frontend Engineer (GOOG-45210)",
  "jobLink": "https://www.google.com/about/careers/applications/jobs/results/123456789-frontend-engineer",
  "description": "About the role\n\nArchitect scalable TypeScript & React interfaces...\n\nResponsibilities\n\n- Collaborate with product and design teams...\n- Own performance and accessibility metrics...",
  "location": "Berlin, Germany"
}
```

> **Note:** In the toolbar popup UI, fields are displayed with human-friendly labels (**Company**, **Role ID / Title**, **Job Link**, **Description**, **Location**). You can also switch JSON output between `camelCase` and `Labels` keys inside **JSON Preview & Format Options**.

---

## Installation

SnapJob requires no build step—load it directly into any Chromium-based browser (Chrome, Edge, Brave, Arc):

1. Clone or download this repository:
   ```bash
   git clone https://github.com/SagiEv/SnapJob.git
   ```
2. Open `chrome://extensions` in your browser.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the `SnapJob` folder (the directory containing `manifest.json`).
5. *(Optional)* Pin **SnapJob** to your toolbar for one-click access to the inspect/edit popup.

---

## Usage

| Action | How |
| :--- | :--- |
| **Quick Copy (JSON or TSV)** | Open any job posting tab and press **`Alt+Shift+C`** *(or your custom shortcut)* |
| **Inspect / Edit / Copy** | Click the **SnapJob** toolbar icon |
| **Change Shortcut or Output Format** | Click the **`⚙`** Settings button in the popup to record a new shortcut or switch between **JSON** and **TSV (Excel / Sheets)** (with or without column headers) |
| **Re-scan SPA Tab** | Click **`↻ Re-scan`** in the popup after navigating to a new listing |

---

## Architecture

SnapJob is built around a **Manifest V3 service worker** coordinating a **multi-frame, 4-layer extraction pipeline** with confidence-based field merging.

```mermaid
flowchart TD
    A["User Trigger<br/>(Alt+Shift+C via hotkey.js / chrome.commands / Popup)"] --> B["Service Worker<br/>(src/background.js)"]
    B -->|"Dedupe (600ms) + Inject allFrames"| C["Frame Runner<br/>(src/content/runner.js)"]

    subgraph Pipeline["4-Layer Extraction Waterfall (per frame)"]
        L1["Layer 1: Site & ATS Adapters<br/>(src/extractors/adapters.js)"]
        L2["Layer 2: JSON-LD & Microdata<br/>(src/extractors/jsonld.js)"]
        L3["Layer 3: Meta & Title Parser<br/>(src/extractors/meta.js)"]
        L4["Layer 4: Generic DOM Heuristic<br/>(src/extractors/heuristic.js)"]
    end

    C --> L1 & L2 & L3 & L4
    L1 & L2 & L3 & L4 --> M["Field Merger & SPA Staleness Guard<br/>(src/extractors/index.js)"]
    M --> F["Top-Frame vs. ATS Iframe Scorer<br/>(src/background.js)"]
    F --> S["JSON Formatter & Completeness Check<br/>(src/shared/schema.js)"]
    S --> CB["3-Tier Clipboard Copy<br/>(src/content/clipboard.js)"]
    S --> T["Shadow DOM Toast Notification<br/>(src/content/toast.js)"]
    S --> P["Popup UI & Storage Cache<br/>(src/popup/popup.js)"]
```

### Extraction Layers

1. **Layer 1 — Site & ATS Adapters (`src/extractors/adapters.js`)**
   High-confidence (`0.95–0.97`) extractors tailored to major job boards and ATS DOM structures (including LinkedIn's 2026 SDUI layout, Comeet/Spark Hire's split Description + Requirements cards, Eightfold PCSX, Workday, Greenhouse, Lever, Ashby, etc.).
2. **Layer 2 — Structured Data (`src/extractors/jsonld.js`)**
   Parses `<script type="application/ld+json">` (`JobPosting`, `@graph` arrays, nested objects) and `itemtype="https://schema.org/JobPosting"` Microdata, mapping `hiringOrganization`, `jobLocation`, `jobLocationType` (`TELECOMMUTE`), `identifier`, and HTML descriptions.
3. **Layer 3 — Metadata & Document Title (`src/extractors/meta.js`)**
   Reads live `document.title`, OpenGraph (`og:title`, `og:site_name`, `og:description`, `og:url`), Twitter cards, and `<link rel="canonical">`, splitting `Role - Company` / `Role at Company` title patterns safely.
4. **Layer 4 — Generic DOM Heuristic (`src/extractors/heuristic.js`)**
   Scores headings by tag, class semantics, and computed font size; detects locations via attributes, map-pin icons (`fa-map-marker`, `bi-geo-alt`, etc.), and English/Hebrew location cues; scores description containers by English/Hebrew job-section cues, list/paragraph richness, link density, and wrapper penalties; then prunes forms, share widgets, navs, and boilerplate lines.

### Key Resilience Mechanisms

- **SPA Staleness Guard** — Compares JSON-LD titles against the live visible title using token similarity (`textSimilarity`); if they diverge on SPAs (e.g., clicking a new job in LinkedIn search), stale JSON-LD confidence is downgraded automatically.
- **Visibility-Aware Text Extraction** — `isHiddenElement()` and `getVisibleInlineText()` ignore `display: none`, `visibility: hidden`, `aria-hidden="true"`, `.sr-only`, `.visually-hidden`, `.ng-hide`, and 1×1 clipped boxes so screen-reader placeholders (e.g., `"Single Position"`) and hidden `@ Company` spans never leak into titles.
- **URL Canonicalization** — Strips 40+ tracking parameters (`utm_*`, `fbclid`, `gclid`, `gh_src`, `lever-source`, `trk`, etc.) and resolves LinkedIn `currentJobId` / Indeed `vjk` URLs into clean canonical links.
- **3-Tier Clipboard Delivery** — Uses `navigator.clipboard.writeText()`, falling back to `document.execCommand('copy')` via a hidden textarea and finally prompting the popup if a host page blocks clipboard access.

---

## Supported Platforms

| Category | Platforms | Extraction Layer |
| :--- | :--- | :--- |
| **Job Boards** | LinkedIn (Classic + 2026 SDUI + Split-Pane), Indeed, Glassdoor | Layer 1 (Adapters) |
| **Enterprise & Tech ATS** | Greenhouse, Lever, Workday, Ashby, Comeet / Spark Hire Recruit, SmartRecruiters, Eightfold.ai (Microsoft, etc.) | Layer 1 (Adapters) |
| **Common ATS Portals** | BambooHR, Workable, Recruitee, HiBob, iCIMS, BreezyHR | Layer 1 (`ats-common`) |
| **Structured Career Pages** | Google Careers, Meta, Stripe, and any site publishing `schema.org/JobPosting` | Layer 2 (JSON-LD) |
| **Custom & CMS Sites** | WordPress portals (e.g., JFrog), Shopify career pages (e.g., Agilite), Israeli/Hebrew RTL ATS (e.g., Adamtotal), custom company pages | Layer 3 + Layer 4 (Heuristic) |

---

## Project Structure

```text
SnapJob/
├── manifest.json                   # Chrome Extension Manifest V3 configuration
├── icons/                          # Extension icons (16, 32, 48, 128px PNG)
├── src/
│   ├── background.js               # Service worker: shortcut routing, allFrames injection, frame merging
│   ├── shared/
│   │   ├── schema.js               # Output formatting (camelCase / Labels), settings, completeness checks
│   │   └── text-utils.js           # HTML-to-text, visibility filtering, URL cleaning, location & title cleanup
│   ├── extractors/
│   │   ├── adapters.js             # Layer 1: Dedicated site & ATS adapters
│   │   ├── jsonld.js               # Layer 2: JSON-LD & Microdata extractor
│   │   ├── meta.js                 # Layer 3: OpenGraph, meta tags, and document.title parser
│   │   ├── heuristic.js            # Layer 4: Generic DOM scoring, pruning & Hebrew/English heuristics
│   │   └── index.js                # Waterfall orchestrator, confidence merger & SPA staleness guard
│   ├── content/
│   │   ├── hotkey.js               # Layout-independent Alt+Shift+C listener across all frames
│   │   ├── runner.js               # Frame entrypoint invoked by service worker
│   │   ├── clipboard.js            # 3-tier clipboard writer
│   │   └── toast.js                # Shadow DOM toast notification UI
│   └── popup/
│       ├── popup.html              # Inspect/edit popup markup
│       ├── popup.css               # Popup styling
│       └── popup.js                # Popup controller, live JSON preview & settings sync
└── tests/
    ├── extractor.test.mjs          # 16 automated Node test cases (extractors, TSV & shortcut schema)
    └── fixtures/                   # 13 real-world HTML snapshots (LinkedIn, Workday, Comeet, Eightfold, Hebrew RTL, etc.)
```

---

## Testing

The test suite uses Node's built-in test runner (`node:test`) with `jsdom` kept **outside** the extension directory (so Chrome's unpacked loader never encounters `node_modules`).

```bash
# Install jsdom in a separate directory (one-time)
mkdir -p ../snapjob-test-env
npm --prefix ../snapjob-test-env install jsdom

# Run the full suite (macOS / Linux)
JSDOM_PATH=../snapjob-test-env/node_modules/jsdom node --test tests/extractor.test.mjs
```

On Windows (PowerShell):

```powershell
$env:JSDOM_PATH="..\snapjob-test-env\node_modules\jsdom"; node --test tests/extractor.test.mjs
```

---

## Permissions & Privacy

SnapJob runs **100% locally in your browser** and makes **zero external network requests**.

| Permission | Why it is needed |
| :--- | :--- |
| `activeTab` | Reads the currently active tab when you trigger extraction via shortcut or popup. |
| `scripting` | Injects the extractor, clipboard helper, and toast notification into the active tab and embedded ATS iframes. |
| `storage` | Saves your format preferences (`camelCase`/`Labels`, pretty-print) and the latest capture for the popup. |
| `host_permissions` (`http://*/*`, `https://*/*`) | Enables the automatic `Alt+Shift+C` keyboard listener across job sites and cross-origin ATS iframes. |

---

<p align="center">
  <img src="screenshots/banner.png" alt="SnapJob — Stop Copying. Start Tracking." width="100%" height="220" />
</p>
