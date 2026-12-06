(function (root) {
  'use strict';

  const ns = (root.__SNAPJOB__ = root.__SNAPJOB__ || {});

  async function copyTextToClipboard(text) {
    const str = String(text || '');

    // Tier 1: Async Clipboard API
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(str);
        return { ok: true, method: 'clipboard-api' };
      } catch (_) {
        // Fall through to execCommand fallback
      }
    }

    // Tier 2: Hidden textarea + document.execCommand('copy')
    if (typeof document !== 'undefined' && document.body) {
      let textarea = null;
      const activeEl = document.activeElement;
      try {
        textarea = document.createElement('textarea');
        textarea.value = str;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.top = '-9999px';
        textarea.style.left = '-9999px';
        textarea.style.width = '1px';
        textarea.style.height = '1px';
        textarea.style.opacity = '0';
        textarea.style.pointerEvents = 'none';
        document.body.appendChild(textarea);

        textarea.focus({ preventScroll: true });
        textarea.select();
        textarea.setSelectionRange(0, str.length);

        const ok = document.execCommand('copy');
        if (ok) {
          return { ok: true, method: 'execCommand' };
        }
      } catch (_) {
        // Fall through to manual copy button in toast
      } finally {
        if (textarea && textarea.parentNode) {
          textarea.parentNode.removeChild(textarea);
        }
        if (activeEl && typeof activeEl.focus === 'function') {
          try {
            activeEl.focus({ preventScroll: true });
          } catch (_) {
            // ignore
          }
        }
      }
    }

    return { ok: false, method: 'failed' };
  }

  ns.clipboard = { copyTextToClipboard };
})(globalThis);
