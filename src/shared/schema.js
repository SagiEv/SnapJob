(function (root) {
  'use strict';

  const ns = (root.__SNAPJOB__ = root.__SNAPJOB__ || {});

  const DEFAULT_SETTINGS = {
    keyStyle: 'camelCase', // 'camelCase' | 'labels'
    prettyPrint: true,
    includeRoleId: true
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

  function normalizeSettings(raw) {
    return {
      keyStyle: raw && raw.keyStyle === 'labels' ? 'labels' : DEFAULT_SETTINGS.keyStyle,
      prettyPrint: raw && typeof raw.prettyPrint === 'boolean' ? raw.prettyPrint : DEFAULT_SETTINGS.prettyPrint,
      includeRoleId: raw && typeof raw.includeRoleId === 'boolean' ? raw.includeRoleId : DEFAULT_SETTINGS.includeRoleId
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
    DEFAULT_SETTINGS,
    FIELD_LABELS,
    normalizeSettings,
    buildJobObject,
    formatJobJson,
    computeCompleteness
  };
})(globalThis);
