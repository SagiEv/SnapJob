(function () {
  'use strict';

  const { schema } = globalThis.__SNAPJOB__;

  const els = {
    company: document.getElementById('companyInput'),
    role: document.getElementById('roleInput'),
    location: document.getElementById('locationInput'),
    link: document.getElementById('linkInput'),
    desc: document.getElementById('descInput'),
    descCount: document.getElementById('descCount'),
    keyStyle: document.getElementById('keyStyleSelect'),
    pretty: document.getElementById('prettyCheck'),
    preview: document.getElementById('jsonPreview'),
    pill: document.getElementById('completenessPill'),
    banner: document.getElementById('statusBanner'),
    refreshBtn: document.getElementById('refreshBtn'),
    copyBtn: document.getElementById('copyBtn')
  };

  let currentSettings = schema.normalizeSettings();

  function showBanner(text, type) {
    if (!text) {
      els.banner.className = 'banner hidden';
      els.banner.textContent = '';
      return;
    }
    els.banner.className = `banner ${type || 'info'}`;
    els.banner.textContent = text;
  }

  function readFormJob() {
    return {
      company: els.company.value,
      roleDisplay: els.role.value,
      jobLink: els.link.value,
      description: els.desc.value,
      location: els.location.value
    };
  }

  function populateForm(capture) {
    if (!capture || !capture.job) return;
    els.company.value = capture.job.company || '';
    els.role.value = capture.roleDisplay || capture.job.roleTitle || '';
    els.location.value = capture.job.location || '';
    els.link.value = capture.job.jobLink || '';
    els.desc.value = capture.job.description || '';
    updatePreview();
  }

  function updatePreview() {
    const job = readFormJob();
    const json = schema.formatJobJson(job, currentSettings);
    const comp = schema.computeCompleteness(job, currentSettings);

    els.preview.textContent = json;
    els.descCount.textContent = `${job.description.trim().length.toLocaleString()} chars`;

    if (comp.missing.length === 0) {
      els.pill.className = 'pill ok';
      els.pill.textContent = '5/5 fields ready';
    } else {
      els.pill.className = 'pill warn';
      els.pill.textContent = `${comp.filled}/${comp.total} fields`;
    }
  }

  async function saveSettingsFromUi() {
    currentSettings = schema.normalizeSettings({
      keyStyle: els.keyStyle.value,
      prettyPrint: els.pretty.checked,
      includeRoleId: true
    });
    updatePreview();
    try {
      await chrome.runtime.sendMessage({ action: 'SAVE_SETTINGS', settings: currentSettings });
    } catch (_) {
      // ignore
    }
  }

  async function extractActiveTab() {
    els.refreshBtn.disabled = true;
    showBanner('Scanning active tab…', 'info');
    try {
      const response = await chrome.runtime.sendMessage({
        action: 'EXTRACT_ACTIVE_TAB',
        copyAndToast: false
      });

      if (response && response.ok && response.capture) {
        populateForm(response.capture);
        const usedIframe = response.capture.meta && response.capture.meta.usedIframe;
        if (response.capture.completeness.filled === 0) {
          showBanner('Could not detect job fields on this page. You can fill them manually below.', 'warn');
        } else if (usedIframe) {
          showBanner('Extracted from embedded job frame.', 'info');
          setTimeout(() => showBanner(''), 2200);
        } else {
          showBanner('');
        }
      } else {
        showBanner((response && response.error) || 'Could not scan this tab.', 'error');
        // Fall back to last captured job if available
        const state = await chrome.runtime.sendMessage({ action: 'GET_STATE' });
        if (state && state.ok && state.lastCapture) {
          populateForm(state.lastCapture);
        }
      }
    } catch (err) {
      showBanner(err && err.message ? err.message : 'Unexpected error scanning tab.', 'error');
    } finally {
      els.refreshBtn.disabled = false;
    }
  }

  async function copyCurrentJson() {
    const json = schema.formatJobJson(readFormJob(), currentSettings);
    try {
      await navigator.clipboard.writeText(json);
      els.copyBtn.textContent = 'Copied!';
      els.copyBtn.classList.add('copied');
      setTimeout(() => {
        els.copyBtn.textContent = 'Copy JSON';
        els.copyBtn.classList.remove('copied');
      }, 1600);
    } catch (_) {
      // Fallback textarea copy inside popup
      const ta = document.createElement('textarea');
      ta.value = json;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      els.copyBtn.textContent = 'Copied!';
      els.copyBtn.classList.add('copied');
      setTimeout(() => {
        els.copyBtn.textContent = 'Copy JSON';
        els.copyBtn.classList.remove('copied');
      }, 1600);
    }
  }

  async function init() {
    try {
      const state = await chrome.runtime.sendMessage({ action: 'GET_STATE' });
      if (state && state.ok && state.settings) {
        currentSettings = schema.normalizeSettings(state.settings);
        els.keyStyle.value = currentSettings.keyStyle;
        els.pretty.checked = currentSettings.prettyPrint;
      }
    } catch (_) {
      // ignore
    }

    for (const input of [els.company, els.role, els.location, els.link, els.desc]) {
      input.addEventListener('input', updatePreview);
    }
    els.keyStyle.addEventListener('change', saveSettingsFromUi);
    els.pretty.addEventListener('change', saveSettingsFromUi);
    els.refreshBtn.addEventListener('click', extractActiveTab);
    els.copyBtn.addEventListener('click', copyCurrentJson);

    await extractActiveTab();
  }

  init();
})();
