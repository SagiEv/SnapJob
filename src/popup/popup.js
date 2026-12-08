(function () {
  'use strict';

  const { schema } = globalThis.__SNAPJOB__;
  const SETTINGS_STORAGE_KEY = 'snapjob_settings';

  const RISKY_BROWSER_COMBOS = new Set([
    'Ctrl+KeyC',
    'Ctrl+KeyV',
    'Ctrl+KeyX',
    'Ctrl+KeyA',
    'Ctrl+KeyW',
    'Ctrl+KeyT',
    'Ctrl+KeyR',
    'Ctrl+KeyL',
    'Ctrl+KeyF',
    'Meta+KeyC',
    'Meta+KeyV',
    'Meta+KeyW',
    'Meta+KeyT',
    'Meta+KeyR'
  ]);

  const els = {
    // Topbar
    headerShortcut: document.getElementById('headerShortcut'),
    refreshBtn: document.getElementById('refreshBtn'),
    settingsBtn: document.getElementById('settingsBtn'),

    // Views
    mainView: document.getElementById('mainView'),
    settingsView: document.getElementById('settingsView'),
    backBtn: document.getElementById('backBtn'),

    // Main view form
    company: document.getElementById('companyInput'),
    role: document.getElementById('roleInput'),
    location: document.getElementById('locationInput'),
    link: document.getElementById('linkInput'),
    desc: document.getElementById('descInput'),
    descCount: document.getElementById('descCount'),
    previewSummary: document.getElementById('previewSummary'),
    outputPreview: document.getElementById('outputPreview'),
    pill: document.getElementById('completenessPill'),
    banner: document.getElementById('statusBanner'),
    copyBtn: document.getElementById('copyBtn'),

    // Settings view — shortcut
    shortcutRecorder: document.getElementById('shortcutRecorder'),
    shortcutDisplay: document.getElementById('shortcutDisplay'),
    shortcutHintInline: document.getElementById('shortcutHintInline'),
    recordShortcutBtn: document.getElementById('recordShortcutBtn'),
    resetShortcutBtn: document.getElementById('resetShortcutBtn'),
    shortcutFeedback: document.getElementById('shortcutFeedback'),

    // Settings view — format
    formatJsonBtn: document.getElementById('formatJsonBtn'),
    formatTsvBtn: document.getElementById('formatTsvBtn'),
    jsonOptions: document.getElementById('jsonOptions'),
    tsvOptions: document.getElementById('tsvOptions'),
    keyStyle: document.getElementById('keyStyleSelect'),
    pretty: document.getElementById('prettyCheck'),
    tsvHeaders: document.getElementById('tsvHeadersCheck'),
    formatFeedback: document.getElementById('formatFeedback')
  };

  let currentSettings = schema.normalizeSettings();
  let isSettingsOpen = false;
  let isRecordingShortcut = false;
  let formatFeedbackTimer = null;

  function showBanner(text, type) {
    if (!text) {
      els.banner.className = 'banner hidden';
      els.banner.textContent = '';
      return;
    }
    els.banner.className = `banner ${type || 'info'}`;
    els.banner.textContent = text;
  }

  function showShortcutFeedback(text, type) {
    if (!text) {
      els.shortcutFeedback.className = 'feedback hidden';
      els.shortcutFeedback.textContent = '';
      return;
    }
    els.shortcutFeedback.className = `feedback ${type || 'ok'}`;
    els.shortcutFeedback.textContent = text;
  }

  function showFormatFeedback(text) {
    if (formatFeedbackTimer) clearTimeout(formatFeedbackTimer);
    if (!text) {
      els.formatFeedback.className = 'feedback hidden';
      els.formatFeedback.textContent = '';
      return;
    }
    els.formatFeedback.className = 'feedback ok';
    els.formatFeedback.textContent = text;
    formatFeedbackTimer = setTimeout(() => {
      els.formatFeedback.className = 'feedback hidden';
      els.formatFeedback.textContent = '';
    }, 2200);
  }

  function renderShortcutKbd(container, shortcut) {
    container.textContent = '';
    const parts = schema.formatShortcutParts(shortcut);
    parts.forEach((part, idx) => {
      if (idx > 0) {
        const plus = document.createElement('span');
        plus.className = 'shortcut-plus';
        plus.textContent = '+';
        container.appendChild(plus);
      }
      const kbd = document.createElement('kbd');
      kbd.textContent = part;
      container.appendChild(kbd);
    });
  }

  function formatLabel() {
    return currentSettings.outputFormat === 'tsv' ? 'TSV' : 'JSON';
  }

  function syncSettingsUi() {
    renderShortcutKbd(els.headerShortcut, currentSettings.shortcut);
    renderShortcutKbd(els.shortcutDisplay, currentSettings.shortcut);

    const isTsv = currentSettings.outputFormat === 'tsv';
    els.formatJsonBtn.classList.toggle('active', !isTsv);
    els.formatJsonBtn.setAttribute('aria-checked', String(!isTsv));
    els.formatTsvBtn.classList.toggle('active', isTsv);
    els.formatTsvBtn.setAttribute('aria-checked', String(isTsv));

    els.jsonOptions.classList.toggle('hidden', isTsv);
    els.tsvOptions.classList.toggle('hidden', !isTsv);

    els.keyStyle.value = currentSettings.keyStyle;
    els.pretty.checked = currentSettings.prettyPrint;
    els.tsvHeaders.checked = currentSettings.tsvIncludeHeaders;

    els.previewSummary.textContent = isTsv
      ? `Output Preview (TSV — ${currentSettings.tsvIncludeHeaders ? 'with headers' : 'row only'})`
      : 'Output Preview (JSON)';
    if (!els.copyBtn.classList.contains('copied')) {
      els.copyBtn.textContent = `Copy ${formatLabel()}`;
    }
  }

  function setSettingsOpen(open) {
    isSettingsOpen = Boolean(open);
    if (!isSettingsOpen && isRecordingShortcut) {
      stopShortcutRecording();
    }
    els.mainView.classList.toggle('hidden', isSettingsOpen);
    els.settingsView.classList.toggle('hidden', !isSettingsOpen);
    els.settingsBtn.classList.toggle('active', isSettingsOpen);
    els.settingsBtn.setAttribute('aria-pressed', String(isSettingsOpen));
    els.refreshBtn.classList.toggle('hidden', isSettingsOpen);
    if (!isSettingsOpen) {
      updatePreview();
    }
  }

  function startShortcutRecording() {
    isRecordingShortcut = true;
    els.shortcutRecorder.classList.add('recording');
    els.shortcutHintInline.textContent = 'Press shortcut… (Esc to cancel)';
    els.recordShortcutBtn.textContent = 'Cancel';
    showShortcutFeedback('');
    els.shortcutRecorder.focus();
  }

  function stopShortcutRecording() {
    isRecordingShortcut = false;
    els.shortcutRecorder.classList.remove('recording');
    els.shortcutHintInline.textContent = 'Click Change to customize';
    els.recordShortcutBtn.textContent = 'Change Shortcut';
  }

  function comboRiskKey(sc) {
    const mods = [];
    if (sc.ctrlKey) mods.push('Ctrl');
    if (sc.altKey) mods.push('Alt');
    if (sc.metaKey) mods.push('Meta');
    if (sc.shiftKey) mods.push('Shift');
    return `${mods.join('+')}+${sc.code}`;
  }

  async function persistSettings(patch, feedbackText) {
    currentSettings = schema.normalizeSettings({
      ...currentSettings,
      ...patch
    });
    syncSettingsUi();
    updatePreview();

    // Persist directly to chrome.storage.local immediately so closing the popup never drops the change
    try {
      if (chrome && chrome.storage && chrome.storage.local) {
        await chrome.storage.local.set({ [SETTINGS_STORAGE_KEY]: currentSettings });
      }
    } catch (_) {
      // Fallback via service worker below
    }

    try {
      await chrome.runtime.sendMessage({ action: 'SAVE_SETTINGS', settings: currentSettings });
    } catch (_) {
      // ignore
    }

    if (feedbackText) {
      showFormatFeedback(feedbackText);
    }
  }

  function handleShortcutKeydown(e) {
    if (!isRecordingShortcut) return;
    e.preventDefault();
    e.stopPropagation();

    if (e.code === 'Escape') {
      stopShortcutRecording();
      showShortcutFeedback('Shortcut change cancelled.', 'warn');
      return;
    }

    // Ignore bare modifier presses until a primary key is pressed
    if (schema.isModifierCode(e.code)) {
      return;
    }

    if (!e.altKey && !e.ctrlKey && !e.metaKey) {
      showShortcutFeedback('Include Alt, Ctrl, or Meta with your key so normal typing isn’t blocked.', 'error');
      return;
    }

    const candidate = schema.normalizeShortcut({
      altKey: e.altKey,
      shiftKey: e.shiftKey,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      code: e.code,
      label: schema.codeToKeyLabel(e.code, e.key)
    });

    stopShortcutRecording();
    persistSettings({ shortcut: candidate });

    const prettyCombo = schema.formatShortcutParts(candidate).join('+');
    if (RISKY_BROWSER_COMBOS.has(comboRiskKey(candidate))) {
      showShortcutFeedback(
        `Saved ${prettyCombo}. Note: this overlaps a common browser shortcut — consider adding Shift.`,
        'warn'
      );
    } else {
      showShortcutFeedback(`Saved shortcut: ${prettyCombo} (active on all open tabs).`, 'ok');
    }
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
    const output = schema.formatJobOutput(job, currentSettings);
    const comp = schema.computeCompleteness(job, currentSettings);

    els.outputPreview.textContent = output;
    els.descCount.textContent = `${job.description.trim().length.toLocaleString()} chars`;

    if (comp.missing.length === 0) {
      els.pill.className = 'pill ok';
      els.pill.textContent = '5/5 fields ready';
    } else {
      els.pill.className = 'pill warn';
      els.pill.textContent = `${comp.filled}/${comp.total} fields`;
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

  async function copyCurrentOutput() {
    const output = schema.formatJobOutput(readFormJob(), currentSettings);
    const label = formatLabel();
    const showCopiedState = () => {
      els.copyBtn.textContent = `Copied ${label}!`;
      els.copyBtn.classList.add('copied');
      setTimeout(() => {
        els.copyBtn.classList.remove('copied');
        els.copyBtn.textContent = `Copy ${formatLabel()}`;
      }, 1600);
    };

    try {
      await navigator.clipboard.writeText(output);
      showCopiedState();
    } catch (_) {
      const ta = document.createElement('textarea');
      ta.value = output;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      showCopiedState();
    }
  }

  async function init() {
    let loaded = false;
    try {
      if (chrome && chrome.storage && chrome.storage.local) {
        const stored = await chrome.storage.local.get(SETTINGS_STORAGE_KEY);
        if (stored && stored[SETTINGS_STORAGE_KEY]) {
          currentSettings = schema.normalizeSettings(stored[SETTINGS_STORAGE_KEY]);
          loaded = true;
        }
      }
    } catch (_) {
      // ignore
    }

    if (!loaded) {
      try {
        const state = await chrome.runtime.sendMessage({ action: 'GET_STATE' });
        if (state && state.ok && state.settings) {
          currentSettings = schema.normalizeSettings(state.settings);
        }
      } catch (_) {
        // ignore
      }
    }

    syncSettingsUi();

    for (const input of [els.company, els.role, els.location, els.link, els.desc]) {
      input.addEventListener('input', updatePreview);
    }

    els.refreshBtn.addEventListener('click', extractActiveTab);
    els.copyBtn.addEventListener('click', copyCurrentOutput);

    els.settingsBtn.addEventListener('click', () => setSettingsOpen(!isSettingsOpen));
    els.backBtn.addEventListener('click', () => setSettingsOpen(false));

    els.recordShortcutBtn.addEventListener('click', () => {
      if (isRecordingShortcut) {
        stopShortcutRecording();
      } else {
        startShortcutRecording();
      }
    });
    els.shortcutRecorder.addEventListener('click', () => {
      if (!isRecordingShortcut) startShortcutRecording();
    });
    els.resetShortcutBtn.addEventListener('click', () => {
      if (isRecordingShortcut) stopShortcutRecording();
      persistSettings({ shortcut: { ...schema.DEFAULT_SHORTCUT } });
      showShortcutFeedback('Reset shortcut to Alt+Shift+C.', 'ok');
    });

    window.addEventListener('keydown', handleShortcutKeydown, true);

    els.formatJsonBtn.addEventListener('click', () =>
      persistSettings({ outputFormat: 'json' }, 'Saved: JSON set as default copy format.')
    );
    els.formatTsvBtn.addEventListener('click', () =>
      persistSettings({ outputFormat: 'tsv' }, 'Saved: TSV (Excel) set as default copy format.')
    );
    els.keyStyle.addEventListener('change', () =>
      persistSettings({ keyStyle: els.keyStyle.value }, 'Saved JSON key style.')
    );
    els.pretty.addEventListener('change', () =>
      persistSettings({ prettyPrint: els.pretty.checked }, 'Saved JSON formatting preference.')
    );
    els.tsvHeaders.addEventListener('change', () =>
      persistSettings(
        { tsvIncludeHeaders: els.tsvHeaders.checked },
        els.tsvHeaders.checked
          ? 'Saved: TSV will include column headers.'
          : 'Saved: TSV will copy data row only (no headers).'
      )
    );

    await extractActiveTab();
  }

  init();
})();
