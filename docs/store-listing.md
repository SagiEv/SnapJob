# Chrome Web Store Listing & Review Guide

Use the copy below when creating your initial SnapJob listing in the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).

---

## Store Listing Fields

### Extension Name
```text
SnapJob — Job Description to JSON
```

### Short Description (127 / 132 chars)
```text
Copy structured job details (company, role title, link, description, location) from any job posting as clean JSON with Alt+Shift+C.
```

### Category
`Productivity`

### Language
`English`

### Detailed Description
```text
SnapJob turns any job posting page into clean, structured JSON on your clipboard with a single shortcut: Alt+Shift+C.

Perfect for job trackers (Notion, Airtable, Google Sheets), personal databases, and AI resume/cover-letter workflows.

KEY FEATURES
• One-Shortcut Capture (Alt+Shift+C) — Works right out of the box across English, Hebrew, and other keyboard layouts.
• Works Everywhere — Built-in adapters for LinkedIn, Workday, Greenhouse, Lever, Ashby, Comeet / Spark Hire Recruit, Indeed, Glassdoor, SmartRecruiters, Eightfold, BambooHR, Workable, Recruitee, HiBob, and iCIMS, plus JSON-LD structured data and a smart DOM fallback for custom career sites (WordPress, Shopify, RTL/Hebrew portals, and more).
• Clean Output — Strips application forms, CV upload widgets, cookie banners, share widgets, and tracking URL parameters (utm_*, fbclid, etc.) while formatting bullet lists cleanly.
• Embedded ATS Iframe Support — Automatically scans embedded job-board iframes and merges the best fields.
• Inspect & Edit Popup — Click the SnapJob toolbar icon to review or tweak extracted fields, preview JSON, toggle camelCase vs. readable label keys, and re-copy.
• 100% Local & Private — Runs completely locally in your browser with zero external servers, zero analytics, and zero tracking.

JSON OUTPUT EXAMPLE
{
  "company": "Google",
  "roleTitle": "Frontend Engineer (GOOG-45210)",
  "jobLink": "https://www.google.com/about/careers/applications/jobs/results/123456789-frontend-engineer",
  "description": "About the role\n\n...",
  "location": "Tel Aviv, Israel"
}
```

---

## Privacy Practices Tab (Review Justifications)

### Single Purpose Description
```text
Extract structured job posting fields (company, role title/ID, canonical job URL, job description, and location) from the active job listing tab and copy them to the user's clipboard as JSON when triggered via Alt+Shift+C or the extension popup.
```

### Permission Justifications

- **`activeTab`**
  > Needed to access the currently active job posting tab when the user clicks the SnapJob toolbar popup or triggers the copy command.

- **`scripting`**
  > Needed to programmatically inject the job extraction scripts, clipboard copy helper, and on-page Shadow DOM confirmation toast into the active tab and any embedded ATS iframes (`allFrames: true`) when the user triggers extraction.

- **`storage`**
  > Needed to store user formatting preferences (JSON key naming style and pretty-printing) and the most recently captured job in `chrome.storage.local` so the user can inspect and edit it inside the popup.

- **`host_permissions` (`http://*/*`, `https://*/*`)**
  > Job postings appear across thousands of distinct company career domains, custom portals, and cross-origin embedded ATS iframes that cannot be enumerated in advance. Host permissions allow SnapJob to attach a lightweight keyboard shortcut listener (`src/content/hotkey.js`) for `Alt+Shift+C` across job pages and inject the extractor into cross-origin ATS iframes when the user triggers extraction. No page content is read or transmitted in the background; DOM extraction runs exclusively upon explicit user action and stays 100% local in the browser.

- **Remote Code**
  > Select **No, I am not using remote code** — all scripts are bundled directly in the extension package.

- **Data Usage Disclosures**
  > Leave **all** data collection checkboxes **unchecked** (SnapJob collects no user data). Check the certification boxes confirming compliance with the Chrome Web Store Developer Program Policies.

- **Privacy Policy URL**
  > `https://github.com/SagiEv/SnapJob/blob/main/PRIVACY.md`

---

## Store Graphic Assets Checklist

| Asset | Dimensions | Status |
| :--- | :--- | :--- |
| Store Icon | `128 × 128` PNG | Ready: `icons/icon128.png` |
| Screenshots (1–5) | `1280 × 800` or `640 × 400` PNG | Capture from Chrome (popup open on a job page + toast notification) |
| Small Promo Tile *(optional)* | `440 × 280` PNG | Optional |
