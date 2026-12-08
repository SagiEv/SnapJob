'use strict';

importScripts('shared/text-utils.js', 'shared/schema.js');

const { textUtils, schema } = globalThis.__SNAPJOB__;

const EXTRACTOR_FILES = [
  'src/shared/text-utils.js',
  'src/shared/schema.js',
  'src/extractors/jsonld.js',
  'src/extractors/meta.js',
  'src/extractors/adapters.js',
  'src/extractors/heuristic.js',
  'src/extractors/index.js',
  'src/content/runner.js'
];

const DELIVERY_FILES = [
  'src/content/clipboard.js',
  'src/content/toast.js'
];

const STORAGE_KEYS = {
  SETTINGS: 'snapjob_settings',
  LAST_CAPTURE: 'snapjob_last_capture'
};

const lastTriggerByTab = new Map();
const TRIGGER_DEDUPE_MS = 600;

function shouldSkipDuplicateTrigger(tabId) {
  if (tabId == null) return false;
  const now = Date.now();
  const prev = lastTriggerByTab.get(tabId) || 0;
  if (now - prev < TRIGGER_DEDUPE_MS) return true;
  lastTriggerByTab.set(tabId, now);
  return false;
}

function isRestrictedUrl(url) {
  if (!url) return true;
  return /^(chrome|edge|about|devtools|view-source|chrome-extension):/i.test(url) ||
    /^https:\/\/chromewebstore\.google\.com/i.test(url) ||
    /^https:\/\/chrome\.google\.com\/webstore/i.test(url);
}

function isEmbedFrameUrl(url) {
  if (!url) return false;
  return /\/embed\b|boards\.greenhouse\.io\/embed|comeet\.co\/jobs-api|icims\.com\/.*in_iframe=1/i.test(url);
}

async function getSettings() {
  try {
    const data = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
    return schema.normalizeSettings(data[STORAGE_KEYS.SETTINGS]);
  } catch (_) {
    return schema.normalizeSettings();
  }
}

async function saveSettings(newSettings) {
  const normalized = schema.normalizeSettings(newSettings);
  await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: normalized });
  return normalized;
}

function mergeFrameResults(frameResults, tabUrl) {
  const valid = frameResults
    .map((r) => r && r.result)
    .filter((r) => r && r.job && r.meta);

  if (valid.length === 0) {
    return {
      job: {
        company: '',
        roleTitle: '',
        roleId: '',
        jobLink: textUtils.cleanJobUrl(tabUrl, tabUrl),
        description: '',
        location: ''
      },
      meta: { frameScore: 0, sources: {}, frameCount: 0 }
    };
  }

  const topFrame = valid.find((r) => r.isTopFrame) || null;
  const sorted = [...valid].sort((a, b) => (b.meta.frameScore || 0) - (a.meta.frameScore || 0));
  const winner = sorted[0];

  // Start with highest-scoring frame
  const job = { ...winner.job };

  // If an embedded ATS iframe won, borrow company & clean top-level link when appropriate
  if (!winner.isTopFrame && topFrame) {
    if (!job.company && topFrame.job.company) {
      job.company = topFrame.job.company;
    }
    if (!job.location && topFrame.job.location) {
      job.location = topFrame.job.location;
    }
    if (isEmbedFrameUrl(winner.frameUrl) || !job.jobLink) {
      job.jobLink = topFrame.job.jobLink || textUtils.cleanJobUrl(tabUrl, tabUrl);
    }
  }

  // Fill any remaining blank fields from other frames
  for (const candidate of sorted.slice(1)) {
    for (const field of ['company', 'roleTitle', 'roleId', 'location', 'description']) {
      if (!job[field] && candidate.job[field]) {
        job[field] = candidate.job[field];
      }
    }
  }

  if (!job.jobLink) {
    job.jobLink = textUtils.cleanJobUrl(tabUrl, tabUrl);
  }

  return {
    job,
    meta: {
      ...winner.meta,
      usedIframe: !winner.isTopFrame,
      frameCount: valid.length
    }
  };
}

async function extractFromTab(tab, options = {}) {
  if (!tab || !tab.id) {
    return { ok: false, error: 'No active tab found.' };
  }

  if (isRestrictedUrl(tab.url)) {
    return {
      ok: false,
      error: 'SnapJob cannot read browser system pages (chrome://, Web Store). Open a job posting tab first.'
    };
  }

  const settings = await getSettings();

  // Inject extractor scripts across all accessible frames (top page + embedded ATS iframes)
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true },
      files: EXTRACTOR_FILES
    });
  } catch (err) {
    // Fallback to top frame only if allFrames fails on restricted subframes
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: EXTRACTOR_FILES
    });
  }

  let frameResults = [];
  try {
    frameResults = await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true },
      func: () => (globalThis.__SNAPJOB__ && globalThis.__SNAPJOB__.runExtraction ? globalThis.__SNAPJOB__.runExtraction() : null)
    });
  } catch (_) {
    frameResults = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => (globalThis.__SNAPJOB__ && globalThis.__SNAPJOB__.runExtraction ? globalThis.__SNAPJOB__.runExtraction() : null)
    });
  }

  const { job, meta } = mergeFrameResults(frameResults, tab.url || '');
  const roleDisplay = textUtils.formatRoleWithId(job.roleTitle, job.roleId, settings.includeRoleId);
  const output = schema.formatJobOutput({ ...job, roleDisplay }, settings);
  const completeness = schema.computeCompleteness({ ...job, roleDisplay }, settings);

  const captureRecord = {
    job,
    roleDisplay,
    output,
    json: output,
    outputFormat: settings.outputFormat,
    completeness,
    meta,
    settings,
    capturedAt: Date.now(),
    tabUrl: tab.url || '',
    tabTitle: tab.title || ''
  };

  await chrome.storage.local.set({ [STORAGE_KEYS.LAST_CAPTURE]: captureRecord });

  let copyResult = null;
  if (options.copyAndToast) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id, frameIds: [0] },
        files: DELIVERY_FILES
      });
      const delivery = await chrome.scripting.executeScript({
        target: { tabId: tab.id, frameIds: [0] },
        args: [
          {
            job,
            roleDisplay,
            output,
            json: output,
            outputFormat: settings.outputFormat,
            tsvIncludeHeaders: settings.tsvIncludeHeaders,
            missing: completeness.missing
          }
        ],
        func: (payload) =>
          globalThis.__SNAPJOB__ && globalThis.__SNAPJOB__.deliverResult
            ? globalThis.__SNAPJOB__.deliverResult(payload)
            : { ok: false, method: 'missing-runner' }
      });
      copyResult = delivery && delivery[0] ? delivery[0].result : null;
    } catch (err) {
      copyResult = { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }

  return {
    ok: true,
    capture: captureRecord,
    copyResult
  };
}

chrome.runtime.onInstalled.addListener(async () => {
  // Inject hotkey listener into already-open tabs so Alt+Shift+C works right away without refreshing
  try {
    const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
    for (const tab of tabs) {
      if (!tab.id || isRestrictedUrl(tab.url)) continue;
      chrome.scripting
        .executeScript({
          target: { tabId: tab.id, allFrames: true },
          files: ['src/content/hotkey.js']
        })
        .catch(() => {});
    }
  } catch (_) {
    // ignore
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'copy-job-json') return;
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (tab && !shouldSkipDuplicateTrigger(tab.id)) {
      await extractFromTab(tab, { copyAndToast: true });
    }
  } catch (err) {
    console.error('[SnapJob] Command execution error:', err);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.action) return false;

  (async () => {
    try {
      if (message.action === 'HOTKEY_COPY_JOB') {
        let tab = sender && sender.tab;
        if (!tab) {
          const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
          tab = activeTab;
        }
        if (!tab || shouldSkipDuplicateTrigger(tab.id)) {
          sendResponse({ ok: true, skipped: true });
          return;
        }
        const result = await extractFromTab(tab, { copyAndToast: true });
        sendResponse(result);
        return;
      }

      if (message.action === 'EXTRACT_ACTIVE_TAB') {
        const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        const result = await extractFromTab(tab, { copyAndToast: Boolean(message.copyAndToast) });
        sendResponse(result);
        return;
      }

      if (message.action === 'GET_STATE') {
        const data = await chrome.storage.local.get([STORAGE_KEYS.SETTINGS, STORAGE_KEYS.LAST_CAPTURE]);
        sendResponse({
          ok: true,
          settings: schema.normalizeSettings(data[STORAGE_KEYS.SETTINGS]),
          lastCapture: data[STORAGE_KEYS.LAST_CAPTURE] || null
        });
        return;
      }

      if (message.action === 'SAVE_SETTINGS') {
        const saved = await saveSettings(message.settings);
        sendResponse({ ok: true, settings: saved });
        return;
      }

      sendResponse({ ok: false, error: `Unknown action: ${message.action}` });
    } catch (err) {
      sendResponse({ ok: false, error: err && err.message ? err.message : String(err) });
    }
  })();

  return true; // keep async message channel open
});
