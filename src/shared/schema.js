(function (root) {
  'use strict';

  const ns = (root.__SNAPJOB__ = root.__SNAPJOB__ || {});

  const DEFAULT_SHORTCUT = {
    altKey: true,
    shiftKey: true,
    ctrlKey: false,
    metaKey: false,
    code: 'KeyC',
    label: 'C'
  };

  const DEFAULT_SETTINGS = {
    outputFormat: 'json', // 'json' | 'tsv'
    keyStyle: 'camelCase', // 'camelCase' | 'labels'
    prettyPrint: true,
    tsvIncludeHeaders: true,
    includeRoleId: true,
    shortcut: { ...DEFAULT_SHORTCUT }
  };

  const FIELD_LABELS = {
    labels: {
      company: 'Company',
      role: 'Role ID / Title',
      jobLink: 'Job Link',
      description: 'Description',
      location: 'Location'
    },
    camelCase: {
      company: 'company',
      role: 'roleTitle',
      jobLink: 'jobLink',
      description: 'description',
      location: 'location'
    }
  };

  const MODIFIER_CODES = new Set([
    'AltLeft',
    'AltRight',
    'ShiftLeft',
    'ShiftRight',
    'ControlLeft',
    'ControlRight',
    'MetaLeft',
    'MetaRight',
    'OSLeft',
    'OSRight'
  ]);

  const SPECIAL_CODE_LABELS = {
    Space: 'Space',
    Backquote: '`',
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    Enter: 'Enter',
    Tab: 'Tab',
    Backspace: 'Backspace',
    Delete: 'Delete',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→'
  };

  function isModifierCode(code) {
    return MODIFIER_CODES.has(String(code || ''));
  }

  function codeToKeyLabel(code, fallbackKey) {
    const c = String(code || '').trim();
    if (!c) return fallbackKey ? String(fallbackKey).toUpperCase() : '';
    if (/^Key[A-Z]$/.test(c)) return c.slice(3);
    if (/^Digit[0-9]$/.test(c)) return c.slice(5);
    if (/^Numpad[0-9]$/.test(c)) return `Num${c.slice(6)}`;
    if (/^F\d{1,2}$/.test(c)) return c;
    if (SPECIAL_CODE_LABELS[c]) return SPECIAL_CODE_LABELS[c];
    if (fallbackKey && String(fallbackKey).length === 1) {
      return String(fallbackKey).toUpperCase();
    }
    return c;
  }

  function normalizeShortcut(raw) {
    if (!raw || typeof raw !== 'object') {
      return { ...DEFAULT_SHORTCUT };
    }
    const code = typeof raw.code === 'string' ? raw.code.trim() : '';
    const altKey = Boolean(raw.altKey);
    const shiftKey = Boolean(raw.shiftKey);
    const ctrlKey = Boolean(raw.ctrlKey);
    const metaKey = Boolean(raw.metaKey);

    // Require at least one primary modifier (Alt, Ctrl, or Meta) and a non-modifier key
    if (!code || isModifierCode(code) || (!altKey && !ctrlKey && !metaKey)) {
      return { ...DEFAULT_SHORTCUT };
    }

    const label =
      typeof raw.label === 'string' && raw.label.trim()
        ? raw.label.trim()
        : codeToKeyLabel(code);

    return {
      altKey,
      shiftKey,
      ctrlKey,
      metaKey,
      code,
      label
    };
  }

  function formatShortcutParts(shortcutInput) {
    const sc = normalizeShortcut(shortcutInput);
    const parts = [];
    if (sc.ctrlKey) parts.push('Ctrl');
    if (sc.altKey) parts.push('Alt');
    if (sc.metaKey) parts.push('Meta');
    if (sc.shiftKey) parts.push('Shift');
    parts.push(sc.label || codeToKeyLabel(sc.code));
    return parts;
  }

  function normalizeSettings(raw) {
    return {
      outputFormat: raw && raw.outputFormat === 'tsv' ? 'tsv' : DEFAULT_SETTINGS.outputFormat,
      keyStyle: raw && raw.keyStyle === 'labels' ? 'labels' : DEFAULT_SETTINGS.keyStyle,
      prettyPrint: raw && typeof raw.prettyPrint === 'boolean' ? raw.prettyPrint : DEFAULT_SETTINGS.prettyPrint,
      tsvIncludeHeaders:
        raw && typeof raw.tsvIncludeHeaders === 'boolean'
          ? raw.tsvIncludeHeaders
          : DEFAULT_SETTINGS.tsvIncludeHeaders,
      includeRoleId:
        raw && typeof raw.includeRoleId === 'boolean' ? raw.includeRoleId : DEFAULT_SETTINGS.includeRoleId,
      shortcut: normalizeShortcut(raw && raw.shortcut)
    };
  }

  function buildJobObject(job, settingsInput) {
    const settings = normalizeSettings(settingsInput);
    const keys = FIELD_LABELS[settings.keyStyle];
    const utils = ns.textUtils;

    const company = utils ? utils.cleanInlineText(job.company || '') : String(job.company || '').trim();
    const roleDisplay = job.roleDisplay != null
      ? (utils ? utils.cleanInlineText(job.roleDisplay) : String(job.roleDisplay).trim())
      : (utils
          ? utils.formatRoleWithId(job.roleTitle || '', job.roleId || '', settings.includeRoleId)
          : String(job.roleTitle || '').trim());
    const jobLink = String(job.jobLink || '').trim();
    const description = utils ? utils.cleanMultilineText(job.description || '') : String(job.description || '').trim();
    const location = utils ? utils.normalizeLocation(job.location || '') : String(job.location || '').trim();

    return {
      [keys.company]: company,
      [keys.role]: roleDisplay,
      [keys.jobLink]: jobLink,
      [keys.description]: description,
      [keys.location]: location
    };
  }

  function formatJobJson(job, settingsInput) {
    const settings = normalizeSettings(settingsInput);
    const payload = buildJobObject(job, settings);
    return JSON.stringify(payload, null, settings.prettyPrint ? 2 : 0);
  }

  function escapeTsvCell(value) {
    const str = String(value == null ? '' : value).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    if (/[\t\n"]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function formatJobTsv(job, settingsInput) {
    const settings = normalizeSettings(settingsInput);
    const labelPayload = buildJobObject(job, { ...settings, keyStyle: 'labels' });
    const headers = Object.keys(labelPayload).map(escapeTsvCell).join('\t');
    const values = Object.values(labelPayload).map(escapeTsvCell).join('\t');
    return settings.tsvIncludeHeaders ? `${headers}\n${values}` : values;
  }

  function formatJobOutput(job, settingsInput) {
    const settings = normalizeSettings(settingsInput);
    if (settings.outputFormat === 'tsv') {
      return formatJobTsv(job, settings);
    }
    return formatJobJson(job, settings);
  }

  function computeCompleteness(job, settingsInput) {
    const labelPayload = buildJobObject(job, { ...normalizeSettings(settingsInput), keyStyle: 'labels' });
    const entries = Object.entries(labelPayload);
    const missing = entries.filter(([, v]) => !v).map(([k]) => k);
    return {
      total: entries.length,
      filled: entries.length - missing.length,
      missing
    };
  }

  ns.schema = {
    DEFAULT_SHORTCUT,
    DEFAULT_SETTINGS,
    FIELD_LABELS,
    isModifierCode,
    codeToKeyLabel,
    normalizeShortcut,
    formatShortcutParts,
    normalizeSettings,
    buildJobObject,
    escapeTsvCell,
    formatJobJson,
    formatJobTsv,
    formatJobOutput,
    computeCompleteness
  };
})(globalThis);
