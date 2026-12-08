(function (root) {
  'use strict';

  if (root.__SNAPJOB_HOTKEY_BOUND__) return;
  root.__SNAPJOB_HOTKEY_BOUND__ = true;

  const STORAGE_KEY = 'snapjob_settings';

  const DEFAULT_SHORTCUT = {
    altKey: true,
    shiftKey: true,
    ctrlKey: false,
    metaKey: false,
    code: 'KeyC'
  };

  let currentShortcut = { ...DEFAULT_SHORTCUT };

  function applyShortcutFromSettings(settings) {
    const sc = settings && settings.shortcut;
    if (
      sc &&
      typeof sc.code === 'string' &&
      sc.code.trim() &&
      (sc.altKey || sc.ctrlKey || sc.metaKey)
    ) {
      currentShortcut = {
        altKey: Boolean(sc.altKey),
        shiftKey: Boolean(sc.shiftKey),
        ctrlKey: Boolean(sc.ctrlKey),
        metaKey: Boolean(sc.metaKey),
        code: sc.code.trim()
      };
    } else {
      currentShortcut = { ...DEFAULT_SHORTCUT };
    }
  }

  // Load saved custom shortcut & listen for live updates across all open tabs
  try {
    if (chrome && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(STORAGE_KEY, (data) => {
        if (chrome.runtime && chrome.runtime.lastError) return;
        if (data && data[STORAGE_KEY]) {
          applyShortcutFromSettings(data[STORAGE_KEY]);
        }
      });
    }
    if (chrome && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName === 'local' && changes[STORAGE_KEY]) {
          applyShortcutFromSettings(changes[STORAGE_KEY].newValue);
        }
      });
    }
  } catch (_) {
    // Fallback to default Alt+Shift+C if storage is unavailable
  }

  function isSnapJobShortcut(e) {
    if (!e || e.repeat) return false;
    const sc = currentShortcut;
    if (
      Boolean(e.altKey) !== sc.altKey ||
      Boolean(e.shiftKey) !== sc.shiftKey ||
      Boolean(e.ctrlKey) !== sc.ctrlKey ||
      Boolean(e.metaKey) !== sc.metaKey
    ) {
      return false;
    }
    // Match physical KeyboardEvent.code so shortcuts work reliably across keyboard layouts (e.g. English & Hebrew)
    if (e.code === sc.code) return true;
    if (/^Key[A-Z]$/.test(sc.code)) {
      return String(e.key || '').toLowerCase() === sc.code.slice(3).toLowerCase();
    }
    return false;
  }

  window.addEventListener(
    'keydown',
    (e) => {
      if (!isSnapJobShortcut(e)) return;
      e.preventDefault();
      e.stopPropagation();
      try {
        chrome.runtime.sendMessage({ action: 'HOTKEY_COPY_JOB' });
      } catch (_) {
        // Extension context may have been invalidated after reload
      }
    },
    true
  );
})(globalThis);
