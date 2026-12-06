# Privacy Policy — SnapJob

**Last Updated:** December 7, 2026

SnapJob ("the Extension") is a browser extension that extracts structured job description details from the active browser tab and copies them to your clipboard as JSON when you trigger it.

## 1. Data Collection

**SnapJob does not collect, store on external servers, sell, or transmit any personal data or browsing history.**

All processing happens **100% locally inside your browser**.

## 2. How Permissions Are Used

- **`activeTab` & `scripting`**: Used solely when you explicitly trigger SnapJob (by pressing `Alt+Shift+C` or clicking the toolbar icon) to read the job posting text on the current tab (including embedded ATS iframes) and copy the resulting JSON to your clipboard.
- **`host_permissions` (`http://*/*`, `https://*/*`)**: Used to register a lightweight keyboard listener (`Alt+Shift+C`) so the shortcut works across arbitrary company career sites and cross-origin ATS iframes without requiring manual per-site setup. The extension does **not** read, inspect, or transmit page content in the background; extraction only runs when you trigger the shortcut or open the popup.
- **`storage`**: Used exclusively via `chrome.storage.local` to save your local formatting preferences (JSON key style, pretty-print toggle) and the most recent captured job so you can inspect or edit it in the popup. This data never leaves your device.

## 3. Third-Party Services & Network Requests

SnapJob makes **zero external network requests**, uses **no analytics or telemetry**, and shares **no data with third parties**.

## 4. Data Retention & Deletion

Because SnapJob only stores preferences and your last capture in `chrome.storage.local`, you can clear all locally stored data at any time by uninstalling the extension or clearing extension storage in Chrome.

## 5. Contact

If you have any questions about this Privacy Policy, please open an issue in the SnapJob GitHub repository.
