(function (root) {
  'use strict';

  const ns = (root.__SNAPJOB__ = root.__SNAPJOB__ || {});

  const TRACKING_PARAMS = new Set([
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'utm_term',
    'utm_content',
    'utm_id',
    'fbclid',
    'gclid',
    'dclid',
    'msclkid',
    'mc_cid',
    'mc_eid',
    'trk',
    'trkinfo',
    'refid',
    'trackingid',
    'ebp',
    'recommendedflavor',
    'midtoken',
    'midsig',
    'lipi',
    'lici',
    'lever-origin',
    'lever-source',
    'lever-via',
    'gh_src',
    'iis',
    'iisn',
    'rx_campaign',
    'rx_group',
    'rx_job',
    'rx_medium',
    'rx_source',
    'src',
    'source',
    'ref',
    'referrer',
    'tk',
    'from',
    'advn',
    'adid',
    'sjdu',
    'xkcb',
    'xpse',
    'fccid',
    'cmpid'
  ]);

  const GENERIC_JOB_HOSTS = new Set([
    'linkedin.com',
    'indeed.com',
    'glassdoor.com',
    'glassdoor.co.uk',
    'glassdoor.co.il',
    'ziprecruiter.com',
    'monster.com',
    'simplyhired.com',
    'careerbuilder.com',
    'dice.com',
    'wellfound.com',
    'angel.co',
    'builtin.com',
    'hired.com',
    'ottaworks.com',
    'otta.com',
    'welcome.tothejungle.com',
    'welcometothejungle.com',
    'alljobs.co.il',
    'drushim.co.il',
    'gotfriends.co.il',
    'secrettelaviv.com',
    'jobmaster.co.il',
    'ethosia.co.il',
    'greenhouse.io',
    'lever.co',
    'ashbyhq.com',
    'comeet.com',
    'comeet.co',
    'myworkdayjobs.com',
    'smartrecruiters.com',
    'bamboohr.com',
    'breezy.hr',
    'icims.com',
    'taleo.net',
    'recruitee.com',
    'workable.com',
    'hibob.com',
    'breezy.hr',
    'jazzhr.com',
    'applytojob.com',
    'jobvite.com',
    'ultipro.com',
    'dayforcehcm.com',
    'successfactors.com',
    'successfactors.eu',
    'rippling.com',
    'personio.de',
    'personio.com',
    'pinpointhq.com',
    'dover.com',
    'teamtailor.com'
  ]);

  const ENTITY_MAP = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&apos;': "'",
    '&nbsp;': ' ',
    '&ndash;': '–',
    '&mdash;': '—',
    '&bull;': '•',
    '&hellip;': '…',
    '&rsquo;': '’',
    '&lsquo;': '‘',
    '&rdquo;': '”',
    '&ldquo;': '“'
  };

  function decodeHtmlEntities(str) {
    if (!str || typeof str !== 'string') return '';
    return str
      .replace(/&(amp|lt|gt|quot|apos|nbsp|ndash|mdash|bull|hellip|rsquo|lsquo|rdquo|ldquo|#39);/gi, (m) => {
        return ENTITY_MAP[m.toLowerCase()] || m;
      })
      .replace(/&#(\d+);/g, (_, dec) => {
        const code = parseInt(dec, 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : _;
      })
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
        const code = parseInt(hex, 16);
        return Number.isFinite(code) ? String.fromCodePoint(code) : _;
      });
  }

  function stripZeroWidth(str) {
    return String(str || '').replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '');
  }

  function cleanInlineText(str) {
    if (!str || typeof str !== 'string') return '';
    return stripZeroWidth(decodeHtmlEntities(str))
      .replace(/\u00A0/g, ' ')
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  function cleanMultilineText(str) {
    if (!str || typeof str !== 'string') return '';
    const lines = stripZeroWidth(decodeHtmlEntities(str))
      .replace(/\u00A0/g, ' ')
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim());

    const out = [];
    let blankCount = 0;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line) {
        // Avoid blank lines between consecutive bullet items ("- ...")
        const prevLine = out.length > 0 ? out[out.length - 1] : '';
        let nextNonEmpty = '';
        for (let j = i + 1; j < lines.length; j++) {
          if (lines[j]) {
            nextNonEmpty = lines[j];
            break;
          }
        }
        if (prevLine.startsWith('- ') && nextNonEmpty.startsWith('- ')) {
          continue;
        }
        blankCount += 1;
        if (blankCount <= 1 && out.length > 0) {
          out.push('');
        }
      } else {
        blankCount = 0;
        out.push(line);
      }
    }
    while (out.length > 0 && out[out.length - 1] === '') {
      out.pop();
    }
    return out.join('\n').trim();
  }

  const BLOCK_TAGS = new Set([
    'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DD', 'DETAILS', 'DIALOG',
    'DIV', 'DL', 'DT', 'FIELDSET', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM',
    'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HGROUP', 'HR', 'MAIN',
    'NAV', 'OL', 'P', 'PRE', 'SECTION', 'TABLE', 'TBODY', 'THEAD', 'TR', 'UL'
  ]);

  const SKIP_TAGS = new Set([
    'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'IFRAME',
    'CANVAS', 'VIDEO', 'AUDIO', 'MAP', 'OBJECT', 'EMBED', 'BUTTON', 'INPUT',
    'SELECT', 'TEXTAREA'
  ]);

  const SR_ONLY_CLASS_RE = /(?:^|\s)(?:sr-only|visually-hidden|visuallyhidden|screen-reader-text|a11y-hidden|u-visually-hidden|ng-hide)(?:\s|$)/i;

  function isHiddenElement(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.hasAttribute && el.hasAttribute('hidden')) return true;
    const ariaHidden = el.getAttribute && el.getAttribute('aria-hidden');
    if (ariaHidden === 'true') return true;
    const cls = typeof el.className === 'string' ? el.className : '';
    if (cls && SR_ONLY_CLASS_RE.test(cls)) return true;
    const styleAttr = (el.getAttribute && el.getAttribute('style')) || '';
    if (/display\s*:\s*none|visibility\s*:\s*hidden|clip-path\s*:\s*inset\(\s*50%/i.test(styleAttr)) return true;
    try {
      const win = el.ownerDocument && el.ownerDocument.defaultView;
      if (win && typeof win.getComputedStyle === 'function') {
        const cs = win.getComputedStyle(el);
        if (cs) {
          if (cs.display === 'none' || cs.visibility === 'hidden') return true;
          if (/inset\(\s*50%/i.test(cs.clipPath || '') || /rect\(\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*\)/i.test(cs.clip || '')) {
            return true;
          }
          if (
            cs.overflow === 'hidden' &&
            (cs.width === '1px' || cs.width === '0px') &&
            (cs.height === '1px' || cs.height === '0px')
          ) {
            return true;
          }
        }
      }
    } catch (_) {
      // ignore cross-realm style errors
    }
    return false;
  }

  function getVisibleInlineText(el) {
    if (!el) return '';
    if (el.nodeType === 3) return cleanInlineText(el.nodeValue || '');
    if (el.nodeType !== 1) return '';
    if (isHiddenElement(el)) return '';

    const parts = [];
    const walk = (node) => {
      if (!node) return;
      if (node.nodeType === 3) {
        const v = node.nodeValue || '';
        if (v) parts.push(v);
        return;
      }
      if (node.nodeType !== 1) return;
      const tag = (node.tagName || '').toUpperCase();
      if (SKIP_TAGS.has(tag)) return;
      if (isHiddenElement(node)) return;
      if (tag === 'BR') {
        parts.push(' ');
        return;
      }
      const isBlock = BLOCK_TAGS.has(tag);
      if (isBlock && parts.length > 0) parts.push(' ');
      for (const child of node.childNodes) {
        walk(child);
      }
      if (isBlock) parts.push(' ');
    };

    for (const child of el.childNodes) {
      walk(child);
    }
    return cleanInlineText(parts.join(''));
  }

  function stripCompanyFromTitle(roleTitle, company) {
    const title = cleanInlineText(roleTitle);
    const comp = cleanInlineText(company);
    if (!title || !comp || comp.length < 2) return title;
    const escaped = comp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const suffixRe = new RegExp(`\\s*(?:@|\\bat\\b|[-–—|])\\s*${escaped}\\s*$`, 'i');
    const stripped = title.replace(suffixRe, '').trim();
    return stripped.length >= 2 ? stripped : title;
  }

  function serializeNodeToText(node, chunks, inListItem) {
    if (!node) return;
    if (node.nodeType === 3) {
      const val = node.nodeValue || '';
      if (val) chunks.push(val);
      return;
    }
    if (node.nodeType !== 1) return;

    const tag = (node.tagName || '').toUpperCase();
    if (SKIP_TAGS.has(tag)) return;
    if (isHiddenElement(node)) return;

    if (tag === 'BR') {
      chunks.push('\n');
      return;
    }
    if (tag === 'HR') {
      chunks.push('\n\n');
      return;
    }

    if (tag === 'LI') {
      const innerChunks = [];
      for (const child of node.childNodes || []) {
        serializeNodeToText(child, innerChunks, true);
      }
      const rawJoined = innerChunks.join('');
      const hasNestedList = Boolean(node.querySelector && node.querySelector('ul, ol'));
      if (hasNestedList) {
        // Trim leading whitespace/newlines before first bullet text while keeping nested sub-bullets
        const normalized = rawJoined.replace(/^[\s\r\n]+/, '');
        if (normalized) {
          chunks.push('\n- ');
          chunks.push(normalized);
          chunks.push('\n');
        }
      } else {
        const innerText = cleanInlineText(rawJoined);
        if (innerText) {
          chunks.push('\n- ' + innerText + '\n');
        }
      }
      return;
    }

    const isHeading = /^H[1-6]$/.test(tag);
    const isBlock = BLOCK_TAGS.has(tag);

    if (isHeading) {
      chunks.push('\n\n');
    } else if (isBlock && !inListItem) {
      chunks.push('\n');
    }

    for (const child of node.childNodes || []) {
      serializeNodeToText(child, chunks, inListItem);
    }

    if (inListItem) {
      if (isBlock) chunks.push(' ');
    } else if (isHeading || tag === 'P' || tag === 'UL' || tag === 'OL') {
      chunks.push('\n\n');
    } else if (isBlock) {
      chunks.push('\n');
    } else if (tag === 'TD' || tag === 'TH') {
      chunks.push('  ');
    }
  }

  function htmlStringToTextFallback(html) {
    return cleanMultilineText(
      String(html || '')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(p|div|section|article|h[1-6]|tr|ul|ol)>/gi, '\n\n')
        .replace(/<li[^>]*>/gi, '\n- ')
        .replace(/<\/li>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
    );
  }

  function htmlToReadableText(input, doc) {
    if (!input) return '';
    if (typeof input === 'string') {
      if (!/[<[&]/.test(input)) {
        return cleanMultilineText(input);
      }
      const targetDoc = doc || (typeof document !== 'undefined' ? document : null);
      if (targetDoc && typeof targetDoc.createElement === 'function') {
        try {
          const container = targetDoc.createElement('div');
          container.innerHTML = input;
          const chunks = [];
          serializeNodeToText(container, chunks);
          const text = cleanMultilineText(chunks.join(''));
          if (text) return text;
        } catch (_) {
          // fallback below
        }
      }
      return htmlStringToTextFallback(input);
    }

    if (typeof input === 'object' && input.nodeType) {
      const chunks = [];
      serializeNodeToText(input, chunks);
      return cleanMultilineText(chunks.join(''));
    }

    return '';
  }

  function cleanJobUrl(rawUrl, fallbackUrl) {
    const candidate = (rawUrl || fallbackUrl || '').trim();
    if (!candidate) return '';

    let parsed;
    try {
      parsed = fallbackUrl ? new URL(candidate, fallbackUrl) : new URL(candidate);
    } catch (_) {
      return candidate;
    }

    const host = parsed.hostname.toLowerCase();

    // LinkedIn split-pane search/collections -> canonical job view URL
    if (host.endsWith('linkedin.com')) {
      const currentJobId = parsed.searchParams.get('currentJobId');
      if (currentJobId && /^\d+$/.test(currentJobId)) {
        return `https://www.linkedin.com/jobs/view/${currentJobId}/`;
      }
      const viewMatch = parsed.pathname.match(/\/jobs\/view\/(?:[^/]+-)?(\d+)/);
      if (viewMatch) {
        return `https://www.linkedin.com/jobs/view/${viewMatch[1]}/`;
      }
    }

    // Indeed split-pane -> canonical viewjob URL
    if (host.includes('indeed.')) {
      const jk = parsed.searchParams.get('vjk') || parsed.searchParams.get('jk');
      if (jk && /^[a-zA-Z0-9_-]+$/.test(jk)) {
        return `${parsed.origin}/viewjob?jk=${encodeURIComponent(jk)}`;
      }
    }

    // Remove common tracking query parameters while keeping job-identifying ones
    for (const key of Array.from(parsed.searchParams.keys())) {
      const lower = key.toLowerCase();
      if (TRACKING_PARAMS.has(lower) || lower.startsWith('utm_')) {
        parsed.searchParams.delete(key);
      }
    }

    // Remove purely cosmetic hashes unless hash-routed SPA
    if (parsed.hash && !parsed.hash.startsWith('#/') && !parsed.hash.includes('job')) {
      parsed.hash = '';
    }

    return parsed.toString();
  }

  function extractRoleId(text, url) {
    const combinedText = String(text || '');

    // Explicit labeled Role / Req / Job ID patterns
    const explicitPatterns = [
      /(?:req(?:uisition)?|job|role|position|opening|vacancy)\s*(?:id|#|no\.?|number|code)\s*[:#-]?\s*([A-Z]{0,5}[-_]?\d{3,10}[A-Z0-9-]*)/i,
      /\b((?:JR|REQ|JOB|R|ID|POS)[-_]?\d{4,9})\b/
    ];

    for (const re of explicitPatterns) {
      const m = combinedText.match(re);
      if (m && m[1]) {
        const id = m[1].trim();
        if (!/^(19|20)\d{2}$/.test(id)) {
          return id;
        }
      }
    }

    // Workday URL requisition ID pattern e.g. _JR12345 or _R-12345
    if (url) {
      const wdMatch = String(url).match(/[_/-]((?:JR|REQ|R)[-_]?\d{4,9})(?:[/?#]|$)/i);
      if (wdMatch && wdMatch[1]) {
        return wdMatch[1].toUpperCase();
      }
    }

    return '';
  }

  function formatRoleWithId(title, roleId, includeRoleId = true) {
    const cleanTitle = cleanInlineText(title);
    const cleanId = cleanInlineText(roleId);

    if (!cleanTitle) return cleanId;
    if (!includeRoleId || !cleanId) return cleanTitle;

    if (cleanTitle.toLowerCase().includes(cleanId.toLowerCase())) {
      return cleanTitle;
    }
    return `${cleanTitle} (${cleanId})`;
  }

  function toTitleCaseSlug(slug) {
    if (!slug) return '';
    return slug
      .replace(/[-_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .map((w) => {
        if (!w) return '';
        if (w.length <= 3 && /^[a-z]+$/i.test(w)) {
          return w.charAt(0).toUpperCase() + w.slice(1);
        }
        return w.charAt(0).toUpperCase() + w.slice(1);
      })
      .join(' ');
  }

  function getRegistrableHost(hostname) {
    const parts = hostname.toLowerCase().replace(/^www\./, '').split('.');
    if (parts.length <= 2) return parts.join('.');
    const lastTwo = parts.slice(-2).join('.');
    if (/^(co|com|org|net|gov|ac)\.[a-z]{2}$/.test(lastTwo) && parts.length >= 3) {
      return parts.slice(-3).join('.');
    }
    return lastTwo;
  }

  function companyFromDomain(hostname, pathname) {
    if (!hostname) return '';
    const host = hostname.toLowerCase().replace(/^www\./, '');
    const path = String(pathname || '');

    // ATS path-based company slugs
    if (
      host === 'boards.greenhouse.io' ||
      host === 'job-boards.greenhouse.io' ||
      host === 'job-boards.eu.greenhouse.io' ||
      host === 'jobs.lever.co' ||
      host === 'jobs.ashbyhq.com' ||
      host === 'jobs.smartrecruiters.com' ||
      host === 'apply.workable.com'
    ) {
      const seg = path.split('/').filter(Boolean)[0];
      if (seg && seg !== 'embed' && seg !== 'jobs') {
        return toTitleCaseSlug(seg);
      }
      return '';
    }

    // Comeet: comeet.com/jobs/<company>/<id>
    if (host.endsWith('comeet.com') || host.endsWith('comeet.co')) {
      const segs = path.split('/').filter(Boolean);
      const jobsIdx = segs.indexOf('jobs');
      if (jobsIdx !== -1 && segs[jobsIdx + 1]) {
        return toTitleCaseSlug(segs[jobsIdx + 1]);
      }
      return '';
    }

    // Subdomain-based ATS: <company>.wd5.myworkdayjobs.com, <company>.bamboohr.com, <company>.breezy.hr, <company>.recruitee.com
    const subdomainAts = host.match(
      /^([a-z0-9-]+)\.(?:wd\d+\.myworkdayjobs\.com|bamboohr\.com|breezy\.hr|recruitee\.com|careers\.hibob\.com|pinpointhq\.com|teamtailor\.com|jobs\.personio\.(?:de|com))$/
    );
    if (subdomainAts && subdomainAts[1] && !['www', 'jobs', 'careers', 'apply'].includes(subdomainAts[1])) {
      return toTitleCaseSlug(subdomainAts[1]);
    }

    // Skip generic aggregators
    const rootDomain = getRegistrableHost(host);
    if (GENERIC_JOB_HOSTS.has(rootDomain) || GENERIC_JOB_HOSTS.has(host)) {
      return '';
    }

    // Company domain (e.g., careers.google.com -> Google, jobs.monday.com -> Monday)
    const domainLabel = rootDomain.split('.')[0];
    if (!domainLabel || ['careers', 'jobs', 'apply', 'hire', 'talent'].includes(domainLabel)) {
      return '';
    }
    return toTitleCaseSlug(domainLabel);
  }

  function cleanCompanyName(raw) {
    let name = cleanInlineText(raw);
    if (!name) return '';
    // Strip common career-portal suffixes (e.g. "JFrog Career Site" -> "JFrog", "Acme Careers Portal" -> "Acme")
    name = name
      .replace(
        /\s*(?:[-–—|:]\s*)?\b(?:careers?\s+(?:site|portal|center|centre|hub|page|website)|job\s+(?:board|portal|site|center|centre|openings)|jobs?\s+(?:board|portal|site)|talent\s+(?:portal|hub|network)|careers|jobs|hiring|recruiting)\b\s*$/i,
        ''
      )
      .replace(/^[\s\-–—|:]+|[\s\-–—|:]+$/g, '')
      .trim();
    return name;
  }

  const NON_LOCATION_SEGMENTS_RE = /^(?:full[- ]?time|part[- ]?time|contract|temporary|permanent|internship|intern|freelance|engineering|software engineering|r&d|research & development|product|design|marketing|sales|finance|legal|hr|human resources|people|operations|customer success|customer support|technical support|developer support|support|security|it|data|analytics|devops|qa|quality assurance)$/i;

  function normalizeLocation(loc) {
    let text = cleanInlineText(loc);
    if (!text) return '';

    text = text
      .replace(/^(?:location|locations|office|work location|based in|city|מיקום(?:\s+המשרה)?|אזור(?:\s+המשרה)?|עיר)\s*[:|-]\s*/i, '')
      .replace(/^[,\s-]+|[,\s-]+$/g, '');

    // If pipe/bullet separated (e.g. "Netanya/Tel Aviv, Israel | Technical Support"),
    // drop trailing department or employment-type segments before normalizing separators.
    if (/[|•·]/.test(text)) {
      const pipeParts = text
        .split(/\s*[|•·]\s*/)
        .map((p) => p.trim())
        .filter((p) => p && !NON_LOCATION_SEGMENTS_RE.test(p));
      if (pipeParts.length > 0) {
        text = pipeParts.join(', ');
      }
    }

    text = text
      .replace(/\s*,\s*,+/g, ', ')
      .replace(/^[,\s-]+|[,\s-]+$/g, '');

    // Deduplicate adjacent identical segments (e.g. "Tel Aviv, Tel Aviv, Israel")
    const parts = text.split(/\s*,\s*/).filter(Boolean);
    const deduped = [];
    const seen = new Set();
    for (const part of parts) {
      const key = part.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        deduped.push(part);
      }
    }

    return deduped.join(', ').trim();
  }

  function tokenize(str) {
    return cleanInlineText(str)
      .toLowerCase()
      .replace(/[^a-z0-9\u0590-\u05FF]+/g, ' ')
      .split(' ')
      .filter((t) => t.length >= 2);
  }

  function textSimilarity(a, b) {
    const tokensA = new Set(tokenize(a));
    const tokensB = new Set(tokenize(b));
    if (tokensA.size === 0 || tokensB.size === 0) return 0;
    let intersection = 0;
    for (const t of tokensA) {
      if (tokensB.has(t)) intersection += 1;
    }
    const union = new Set([...tokensA, ...tokensB]).size;
    return union === 0 ? 0 : intersection / union;
  }

  ns.textUtils = {
    decodeHtmlEntities,
    cleanInlineText,
    cleanMultilineText,
    getVisibleInlineText,
    stripCompanyFromTitle,
    htmlToReadableText,
    cleanJobUrl,
    extractRoleId,
    formatRoleWithId,
    companyFromDomain,
    cleanCompanyName,
    normalizeLocation,
    textSimilarity,
    isHiddenElement,
    GENERIC_JOB_HOSTS
  };
})(globalThis);
