(function (root) {
  'use strict';

  const ns = (root.__SNAPJOB__ = root.__SNAPJOB__ || {});
  ns.extractors = ns.extractors || {};

  function isJobPostingType(typeVal) {
    if (!typeVal) return false;
    if (Array.isArray(typeVal)) return typeVal.some(isJobPostingType);
    return /JobPosting$/i.test(String(typeVal).trim());
  }

  function safeParseJsonLd(rawText) {
    if (!rawText || typeof rawText !== 'string') return null;
    const trimmed = rawText.trim();
    if (!trimmed) return null;
    try {
      return JSON.parse(trimmed);
    } catch (_) {
      // Tolerate common JSON-LD issues: raw control chars inside strings or trailing commas
      try {
        const repaired = trimmed
          .replace(/,\s*([}\]])/g, '$1')
          .replace(/[\u0000-\u0019]+/g, ' ');
        return JSON.parse(repaired);
      } catch (__) {
        return null;
      }
    }
  }

  function collectJobPostings(node, results, visited) {
    if (!node || typeof node !== 'object') return;
    if (visited.has(node)) return;
    visited.add(node);

    if (Array.isArray(node)) {
      for (const item of node) collectJobPostings(item, results, visited);
      return;
    }

    if (isJobPostingType(node['@type'])) {
      results.push(node);
    }

    if (Array.isArray(node['@graph'])) {
      collectJobPostings(node['@graph'], results, visited);
    }

    for (const key of ['mainEntity', 'mainEntityOfPage', 'itemListElement', 'about']) {
      if (node[key] && typeof node[key] === 'object') {
        collectJobPostings(node[key], results, visited);
      }
    }
  }

  function formatPostalAddress(addr) {
    if (!addr) return '';
    if (typeof addr === 'string') return addr;
    const parts = [
      addr.addressLocality,
      addr.addressRegion,
      typeof addr.addressCountry === 'object' ? addr.addressCountry.name : addr.addressCountry
    ].filter((v) => typeof v === 'string' && v.trim());
    return parts.join(', ');
  }

  function extractLocationFromPosting(posting, utils) {
    const locations = [];

    const pushLoc = (val) => {
      const normalized = utils.normalizeLocation(val);
      if (normalized && !locations.some((l) => l.toLowerCase() === normalized.toLowerCase())) {
        locations.push(normalized);
      }
    };

    const rawLocs = posting.jobLocation
      ? Array.isArray(posting.jobLocation)
        ? posting.jobLocation
        : [posting.jobLocation]
      : [];

    for (const loc of rawLocs) {
      if (!loc) continue;
      if (typeof loc === 'string') {
        pushLoc(loc);
      } else if (loc.address) {
        pushLoc(formatPostalAddress(loc.address));
      } else if (loc.name) {
        pushLoc(loc.name);
      }
    }

    if (locations.length === 0 && posting.applicantLocationRequirements) {
      const reqs = Array.isArray(posting.applicantLocationRequirements)
        ? posting.applicantLocationRequirements
        : [posting.applicantLocationRequirements];
      for (const r of reqs) {
        if (typeof r === 'string') pushLoc(r);
        else if (r && r.name) pushLoc(r.name);
      }
    }

    const isTelecommute = String(posting.jobLocationType || '').toUpperCase().includes('TELECOMMUTE');
    if (isTelecommute) {
      if (locations.length === 0) {
        locations.push('Remote');
      } else if (!locations.some((l) => /remote/i.test(l))) {
        locations[0] = `${locations[0]} (Remote)`;
      }
    }

    return locations.slice(0, 3).join(' / ');
  }

  function extractIdentifier(posting, utils) {
    const id = posting.identifier;
    if (!id) return '';
    if (typeof id === 'string' || typeof id === 'number') {
      return utils.cleanInlineText(String(id));
    }
    if (Array.isArray(id)) {
      for (const item of id) {
        const val = extractIdentifier({ identifier: item }, utils);
        if (val) return val;
      }
      return '';
    }
    if (typeof id === 'object' && id.value != null) {
      return utils.cleanInlineText(String(id.value));
    }
    return '';
  }

  function extractMicrodata(doc, utils) {
    const scope = doc.querySelector('[itemtype*="JobPosting" i]');
    if (!scope) return null;

    const getProp = (prop) => {
      const el = scope.querySelector(`[itemprop="${prop}"]`);
      if (!el) return '';
      return utils.cleanInlineText(el.getAttribute('content') || el.textContent || '');
    };

    const descEl = scope.querySelector('[itemprop="description"]');
    const locParts = [
      getProp('addressLocality'),
      getProp('addressRegion'),
      getProp('addressCountry')
    ].filter(Boolean);

    const company =
      getProp('hiringOrganization') ||
      (() => {
        const org = scope.querySelector('[itemprop="hiringOrganization"]');
        if (!org) return '';
        const nameEl = org.querySelector('[itemprop="name"]');
        return utils.cleanInlineText((nameEl || org).textContent || '');
      })();

    const result = {
      company,
      roleTitle: getProp('title') || getProp('name'),
      roleId: getProp('identifier'),
      jobLink: getProp('url'),
      description: descEl ? utils.htmlToReadableText(descEl, doc) : '',
      location: utils.normalizeLocation(locParts.join(', ') || getProp('jobLocation'))
    };

    if (!result.roleTitle && !result.description && !result.company) return null;
    return result;
  }

  function extractJsonLd(doc, pageUrl) {
    const utils = ns.textUtils;
    const scripts = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'));
    const postings = [];
    const visited = new WeakSet();

    for (const script of scripts) {
      const parsed = safeParseJsonLd(script.textContent || '');
      if (parsed) collectJobPostings(parsed, postings, visited);
    }

    if (postings.length > 0) {
      // If multiple JobPostings exist on a page, pick the richest one (or one matching current URL)
      let best = postings[0];
      let bestScore = -1;
      for (const p of postings) {
        let score = 0;
        if (p.title) score += 3;
        if (p.description) score += 4;
        if (p.hiringOrganization) score += 2;
        if (p.jobLocation) score += 2;
        if (p.url && pageUrl && String(pageUrl).includes(String(p.url))) score += 5;
        if (score > bestScore) {
          bestScore = score;
          best = p;
        }
      }

      const org = best.hiringOrganization;
      const company =
        typeof org === 'string'
          ? utils.cleanInlineText(org)
          : org && typeof org === 'object'
            ? utils.cleanInlineText(org.name || org.legalName || '')
            : '';

      const roleTitle = utils.cleanInlineText(best.title || best.name || '');
      const roleId = extractIdentifier(best, utils);
      const description = utils.htmlToReadableText(best.description || '', doc);
      const location = extractLocationFromPosting(best, utils);
      const rawUrl = typeof best.url === 'string' ? best.url : '';
      const jobLink = rawUrl ? utils.cleanJobUrl(rawUrl, pageUrl) : '';

      return {
        source: 'json-ld',
        confidence: {
          company: company ? 0.92 : 0,
          roleTitle: roleTitle ? 0.92 : 0,
          roleId: roleId ? 0.9 : 0,
          jobLink: jobLink ? 0.78 : 0,
          description: description.length >= 60 ? 0.92 : description ? 0.65 : 0,
          location: location ? 0.9 : 0
        },
        fields: { company, roleTitle, roleId, jobLink, description, location }
      };
    }

    const micro = extractMicrodata(doc, utils);
    if (micro) {
      return {
        source: 'microdata',
        confidence: {
          company: micro.company ? 0.85 : 0,
          roleTitle: micro.roleTitle ? 0.85 : 0,
          roleId: micro.roleId ? 0.8 : 0,
          jobLink: micro.jobLink ? 0.72 : 0,
          description: micro.description.length >= 60 ? 0.85 : micro.description ? 0.6 : 0,
          location: micro.location ? 0.84 : 0
        },
        fields: micro
      };
    }

    return null;
  }

  ns.extractors.extractJsonLd = extractJsonLd;
})(globalThis);
