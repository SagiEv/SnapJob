(function (root) {
  'use strict';

  const ns = (root.__SNAPJOB__ = root.__SNAPJOB__ || {});
  ns.extractors = ns.extractors || {};

  const NOISE_SITE_SUFFIXES = [
    'careers',
    'jobs',
    'job',
    'hiring',
    'apply',
    'linkedin',
    'indeed',
    'glassdoor',
    'greenhouse',
    'lever',
    'ashby',
    'workday',
    'comeet',
    'smartrecruiters',
    'bamboohr',
    'icims',
    'job board',
    'job application'
  ];

  function isNoiseSegment(seg) {
    const lower = seg.toLowerCase().trim();
    if (!lower) return true;
    return NOISE_SITE_SUFFIXES.some((s) => lower === s || lower.endsWith(` ${s}`) && lower.length <= s.length + 4);
  }

  function parseTitlePatterns(rawTitle, knownCompany, utils) {
    // Strip leading notification counters like "(3) Role | Company | LinkedIn"
    const title = utils.cleanInlineText(rawTitle).replace(/^\(\d+\+?\)\s*/, '');
    if (!title) return { roleTitle: '', company: '', location: '' };

    // Pattern: "Job Application for <Role> at <Company>" (Greenhouse standard)
    const ghMatch = title.match(/^Job Application for\s+(.+?)\s+at\s+(.+)$/i);
    if (ghMatch) {
      return {
        roleTitle: utils.cleanInlineText(ghMatch[1]),
        company: utils.cleanInlineText(ghMatch[2]),
        location: ''
      };
    }

    // Pattern: "<Company> is hiring <Role> in <Location>" or "<Role> at <Company>"
    const hiringMatch = title.match(/^(.+?)\s+(?:is\s+hiring|hiring)\s+(?:a\s+|an\s+)?(.+?)(?:\s+in\s+([^|–—-]+))?(?:\s*[|–—-].*)?$/i);
    if (hiringMatch) {
      return {
        company: utils.cleanInlineText(hiringMatch[1]),
        roleTitle: utils.cleanInlineText(hiringMatch[2]),
        location: utils.normalizeLocation(hiringMatch[3] || '')
      };
    }

    // Prefer pipe "|" delimiters first so hyphens inside company names (e.g. "iGATES - INFORMATION GATES Ltd") stay intact
    const delimiterRe = title.includes('|') ? /\s*\|\s*/ : /\s*(?:—|–|\s-\s)\s*/;
    const segments = title
      .split(delimiterRe)
      .map((s) => utils.cleanInlineText(s))
      .filter((s) => s && !isNoiseSegment(s));

    if (segments.length === 0) return { roleTitle: '', company: '', location: '' };

    // Handle "<Role> at <Company>" inside first segment
    const atMatch = segments[0].match(/^(.+?)\s+at\s+(.+)$/i);
    if (atMatch && atMatch[1].length >= 3 && atMatch[2].length >= 2) {
      return {
        roleTitle: utils.cleanInlineText(atMatch[1]),
        company: utils.cleanInlineText(atMatch[2]),
        location: segments.length > 1 && segments[1].length < 40 ? segments[1] : ''
      };
    }

    // If first segment matches known company, second is likely role
    if (
      knownCompany &&
      segments.length >= 2 &&
      segments[0].toLowerCase().includes(knownCompany.toLowerCase())
    ) {
      return {
        company: segments[0],
        roleTitle: segments[1],
        location: ''
      };
    }

    // Otherwise first segment is typically Role, last/second is Company
    return {
      roleTitle: segments[0],
      company: segments.length >= 2 ? segments[segments.length - 1] : '',
      location: ''
    };
  }

  function extractMeta(doc, pageUrl) {
    const utils = ns.textUtils;

    const getMeta = (selector) => {
      const el = doc.querySelector(selector);
      return el ? utils.cleanInlineText(el.getAttribute('content') || '') : '';
    };

    const ogTitle = getMeta('meta[property="og:title"]') || getMeta('meta[name="twitter:title"]');
    const ogSiteName = getMeta('meta[property="og:site_name"]') || getMeta('meta[name="application-name"]');
    const ogDesc = getMeta('meta[property="og:description"]') || getMeta('meta[name="description"]');
    const ogUrl = getMeta('meta[property="og:url"]');
    const canonicalEl = doc.querySelector('link[rel="canonical"]');
    const canonicalHref = canonicalEl ? (canonicalEl.getAttribute('href') || '').trim() : '';

    let hostname = '';
    let pathname = '';
    try {
      const u = new URL(pageUrl);
      hostname = u.hostname;
      pathname = u.pathname;
    } catch (_) {
      // ignore
    }

    const domainCompany = utils.companyFromDomain(hostname, pathname);
    const cleanedSiteName =
      ogSiteName && !isNoiseSegment(ogSiteName) ? utils.cleanCompanyName(ogSiteName) : '';

    // Parse both live document.title (updated by SPAs) and static og:title;
    // ignore generic/empty placeholders like " | Microsoft Careers"
    const knownCo = cleanedSiteName || domainCompany;
    const parsedDocTitle = parseTitlePatterns(doc.title || '', knownCo, utils);
    const parsedOgTitle = parseTitlePatterns(ogTitle || '', knownCo, utils);

    const isPlaceholderRole = (r) =>
      !r ||
      (knownCo && r.toLowerCase() === knownCo.toLowerCase()) ||
      /^(?:careers?|jobs?|home|single position|job details?)$/i.test(utils.cleanCompanyName(r) || r);

    const parsedTitle = !isPlaceholderRole(parsedDocTitle.roleTitle)
      ? parsedDocTitle
      : !isPlaceholderRole(parsedOgTitle.roleTitle)
        ? parsedOgTitle
        : {
            roleTitle: '',
            company: parsedDocTitle.company || parsedOgTitle.company || '',
            location: parsedDocTitle.location || parsedOgTitle.location || ''
          };

    const parsedCompany = utils.cleanCompanyName(parsedTitle.company);

    const company = cleanedSiteName || parsedCompany || domainCompany;
    const titleMatchesDomain =
      Boolean(parsedCompany && domainCompany) &&
      parsedCompany.toLowerCase().replace(/\s+/g, '') === domainCompany.toLowerCase().replace(/\s+/g, '');
    const companyConfidence = cleanedSiteName
      ? 0.68
      : titleMatchesDomain
        ? 0.66
        : parsedCompany
          ? 0.58
          : domainCompany
            ? 0.48
            : 0;
    const roleTitle = parsedTitle.roleTitle || '';
    const roleId = utils.extractRoleId(`${doc.title || ''} ${ogTitle}`, pageUrl);

    // Only trust canonical / og:url if it doesn't collapse a specific job page to the site root
    let bestUrl = utils.cleanJobUrl(pageUrl, pageUrl);
    for (const candidate of [canonicalHref, ogUrl]) {
      if (!candidate) continue;
      const cleaned = utils.cleanJobUrl(candidate, pageUrl);
      try {
        const cUrl = new URL(cleaned);
        const pUrl = new URL(bestUrl);
        const candidateHasPath = cUrl.pathname && cUrl.pathname !== '/' && cUrl.pathname.length > 3;
        // Avoid overwriting LinkedIn/Indeed canonicalized job view URL with generic search URL
        if (
          candidateHasPath &&
          cUrl.hostname === pUrl.hostname &&
          !/linkedin\.com\/jobs\/search|indeed\.[^/]+\/jobs/i.test(cleaned)
        ) {
          // Keep current URL if it already points to a specific viewjob/view/<id>
          if (!/linkedin\.com\/jobs\/view\/\d+|viewjob\?jk=/i.test(bestUrl)) {
            bestUrl = cleaned;
            break;
          }
        }
      } catch (_) {
        // ignore
      }
    }

    return {
      source: 'meta',
      confidence: {
        company: companyConfidence,
        roleTitle: roleTitle ? 0.58 : 0,
        roleId: roleId ? 0.55 : 0,
        jobLink: bestUrl ? 0.75 : 0,
        description: ogDesc.length >= 100 ? 0.32 : ogDesc ? 0.2 : 0,
        location: parsedTitle.location ? 0.45 : 0
      },
      fields: {
        company,
        roleTitle,
        roleId,
        jobLink: bestUrl,
        description: ogDesc,
        location: parsedTitle.location
      }
    };
  }

  ns.extractors.extractMeta = extractMeta;
})(globalThis);
