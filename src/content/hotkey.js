(function (root) {
  'use strict';

  if (root.__SNAPJOB_HOTKEY_BOUND__) return;
  root.__SNAPJOB_HOTKEY_BOUND__ = true;

  function isSnapJobShortcut(e) {
    if (!e || e.repeat) return false;
    if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return false;
    // Match physical KeyC so it works reliably across keyboard layouts (e.g. English & Hebrew)
    return e.code === 'KeyC' || String(e.key || '').toLowerCase() === 'c';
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
