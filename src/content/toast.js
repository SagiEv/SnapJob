(function (root) {
  'use strict';

  const ns = (root.__SNAPJOB__ = root.__SNAPJOB__ || {});

  const HOST_ID = 'snapjob-toast-host';

  function truncate(str, maxLen) {
    const s = String(str || '').trim();
    if (!s) return '—';
    return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;
  }

  function showToast(options) {
    if (typeof document === 'undefined' || !document.documentElement) return;

    const existing = document.getElementById(HOST_ID);
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }

    const host = document.createElement('div');
    host.id = HOST_ID;
    host.style.cssText = 'position:fixed;bottom:20px;right:20px;z-index:2147483647;pointer-events:none;';
    document.documentElement.appendChild(host);

    const shadow = host.attachShadow({ mode: 'open' });

    const copied = Boolean(options.copied);
    const missing = Array.isArray(options.missing) ? options.missing : [];
    const job = options.job || {};
    const copyText = options.output != null ? options.output : (options.json || '');
    const outputFormat = options.outputFormat === 'tsv' ? 'tsv' : 'json';
    const formatLabel = outputFormat === 'tsv' ? 'TSV' : 'JSON';
    const copiedTitle =
      outputFormat === 'tsv'
        ? (options.tsvIncludeHeaders === false ? 'Copied Job TSV (row)' : 'Copied Job TSV')
        : 'Copied Job JSON';
    const descChars = (job.description || '').length;

    const statusColor = copied ? '#10b981' : '#f59e0b';
    const statusTitle = copied ? copiedTitle : 'Extracted — Click to Copy';
    const roleDisplay = options.roleDisplay || job.roleTitle || '—';

    const style = document.createElement('style');
    style.textContent = `
      :host {
        all: initial;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      }
      .card {
        pointer-events: auto;
        width: 340px;
        max-width: calc(100vw - 32px);
        background: rgba(15, 23, 42, 0.96);
        color: #f8fafc;
        border: 1px solid rgba(148, 163, 184, 0.22);
        border-radius: 12px;
        box-shadow: 0 18px 40px rgba(0, 0, 0, 0.38), 0 0 0 1px rgba(255, 255, 255, 0.04) inset;
        padding: 13px 14px;
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        opacity: 0;
        transform: translateY(10px) scale(0.98);
        transition: opacity 180ms ease, transform 180ms ease;
      }
      .card.visible {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
      .header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 8px;
      }
      .title-wrap {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 13px;
        font-weight: 600;
        letter-spacing: 0.01em;
      }
      .dot {
        width: 9px;
        height: 9px;
        border-radius: 999px;
        background: ${statusColor};
        box-shadow: 0 0 0 3px ${copied ? 'rgba(16,185,129,0.22)' : 'rgba(245,158,11,0.24)'};
        flex-shrink: 0;
      }
      .close-btn {
        background: transparent;
        border: none;
        color: #94a3b8;
        cursor: pointer;
        font-size: 16px;
        line-height: 1;
        padding: 2px 5px;
        border-radius: 6px;
      }
      .close-btn:hover {
        color: #f8fafc;
        background: rgba(255, 255, 255, 0.08);
      }
      .meta {
        display: grid;
        grid-template-columns: 68px 1fr;
        gap: 4px 8px;
        font-size: 12px;
        line-height: 1.4;
        color: #e2e8f0;
      }
      .label {
        color: #94a3b8;
        font-weight: 500;
      }
      .value {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .footer {
        margin-top: 10px;
        padding-top: 8px;
        border-top: 1px solid rgba(148, 163, 184, 0.16);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 11px;
      }
      .badge-warn {
        color: #fcd34d;
        background: rgba(245, 158, 11, 0.15);
        border: 1px solid rgba(245, 158, 11, 0.3);
        border-radius: 999px;
        padding: 2px 8px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .badge-ok {
        color: #6ee7b7;
        font-weight: 500;
      }
      .copy-btn {
        background: #4f46e5;
        color: #ffffff;
        border: none;
        border-radius: 7px;
        padding: 4px 10px;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
        flex-shrink: 0;
        transition: background 140ms ease;
      }
      .copy-btn:hover {
        background: #4338ca;
      }
    `;

    const card = document.createElement('div');
    card.className = 'card';

    const header = document.createElement('div');
    header.className = 'header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'title-wrap';
    const dot = document.createElement('span');
    dot.className = 'dot';
    const titleSpan = document.createElement('span');
    titleSpan.textContent = statusTitle;
    titleWrap.append(dot, titleSpan);

    const closeBtn = document.createElement('button');
    closeBtn.className = 'close-btn';
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Close notification');
    closeBtn.textContent = '×';

    header.append(titleWrap, closeBtn);

    const meta = document.createElement('div');
    meta.className = 'meta';

    const rows = [
      ['Company', truncate(job.company, 44)],
      ['Role', truncate(roleDisplay, 44)],
      ['Location', truncate(job.location, 44)],
      ['Desc', descChars > 0 ? `${descChars.toLocaleString()} chars` : '—']
    ];

    for (const [labelText, valText] of rows) {
      const l = document.createElement('div');
      l.className = 'label';
      l.textContent = labelText;
      const v = document.createElement('div');
      v.className = 'value';
      v.textContent = valText;
      meta.append(l, v);
    }

    const footer = document.createElement('div');
    footer.className = 'footer';

    const badge = document.createElement('div');
    if (missing.length > 0) {
      badge.className = 'badge-warn';
      badge.textContent = `Missing: ${missing.join(', ')}`;
    } else {
      badge.className = 'badge-ok';
      badge.textContent = 'All 5 fields captured';
    }

    const copyBtn = document.createElement('button');
    copyBtn.className = 'copy-btn';
    copyBtn.type = 'button';
    copyBtn.textContent = copied ? 'Copy again' : `Copy ${formatLabel}`;

    footer.append(badge, copyBtn);
    card.append(header, meta, footer);
    shadow.append(style, card);

    let dismissTimer = null;
    const removeToast = () => {
      card.classList.remove('visible');
      setTimeout(() => {
        if (host.parentNode) host.parentNode.removeChild(host);
      }, 200);
    };

    const scheduleDismiss = (ms) => {
      if (dismissTimer) clearTimeout(dismissTimer);
      dismissTimer = setTimeout(removeToast, ms);
    };

    closeBtn.addEventListener('click', removeToast);

    copyBtn.addEventListener('click', async () => {
      if (ns.clipboard) {
        const res = await ns.clipboard.copyTextToClipboard(copyText);
        if (res.ok) {
          titleSpan.textContent = copiedTitle;
          dot.style.background = '#10b981';
          copyBtn.textContent = 'Copied!';
          scheduleDismiss(2200);
        }
      }
    });

    card.addEventListener('mouseenter', () => {
      if (dismissTimer) clearTimeout(dismissTimer);
    });
    card.addEventListener('mouseleave', () => {
      scheduleDismiss(2400);
    });

    requestAnimationFrame(() => {
      card.classList.add('visible');
    });

    scheduleDismiss(copied ? 3800 : 7500);
  }

  ns.toast = { showToast };
})(globalThis);
