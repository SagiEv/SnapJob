(function (root) {
  'use strict';

  const ns = (root.__SNAPJOB__ = root.__SNAPJOB__ || {});
  ns.extractors = ns.extractors || {};

  const JOB_SECTION_CUES = [
    /\bresponsibilit(?:y|ies)\b/i,
    /\brequirements?\b/i,
    /\bqualifications?\b/i,
    /\bwhat you(?:'|’)?ll do\b/i,
    /\babout the (?:role|job|position|team)\b/i,
    /\bwho you are\b/i,
    /\byour (?:role|impact|experience)\b/i,
    /\bnice to have\b/i,
    /\bwhat we(?:'|’)?re looking for\b/i,
    /\bwhat you bring\b/i,
    /\bexperience\b/i,
    /\bskills?\b/i,
    /\bbenefits?\b/i,
    /\bcompensation\b/i,
    /\bjob description\b/i,
    // Hebrew job-description section cues
    /תיאור התפקיד/,
    /תחומי אחריות/,
    /דרישות (?:חובה|התפקיד|המשרה|סף)/,
    /יתרון משמעותי|יתרונות/,
    /כישורים אישיים|כישורים/,
    /היקף משרה/
  ];

  const NOISE_LOCATION_RE = /^(?:all locations?|filter|select location|search|location|locations|view all|jobs in|careers|כל האזורים|בחר מיקום|מיקום)$/i;
  const LOCATION_CUE_RE = /\b(remote|hybrid|on-?site|in-?office|tel aviv|jerusalem|haifa|herzliya|ramat gan|ra'?anana|israel|new york|san francisco|seattle|austin|boston|chicago|los angeles|london|berlin|amsterdam|dublin|paris|toronto|singapore|tokyo|sydney|united states|usa|uk|germany|canada|europe|emea|apac)\b|(?:תל[\s-]?אביב|ירושלים|חיפה|באר[\s-]?שבע|רמת[\s-]?גן|הרצליה|פתח[\s-]?תקווה|ראשון[\s-]?לציון|נתניה|רחובות|חולון|בני[\s-]?ברק|אשדוד|מודיעין|רעננה|כפר[\s-]?סבא|הוד[\s-]?השרון|יקנעם|קיסריה|לוד|רמלה|אילת|עפולה|נהריה|אשקלון|יו"ש|היברידי|מהבית|עבודה מרחוק|ישראל)/i;

  function isInsideChrome(el) {
    if (!el || !el.closest) return false;
    return Boolean(el.closest('nav, footer, aside, [role="navigation"], [role="banner"], [role="contentinfo"]'));
  }

  function findBestTitle(doc, utils) {
    const candidates = [];
    const headings = Array.from(
      doc.querySelectorAll(
        'h1, h2, [data-testid*="title" i], [data-test-id*="title" i], [class*="job-title" i], [class*="jobTitle" i], [class*="position-title" i], [class*="positionTitle" i], [class*="role-title" i]'
      )
    );

    for (const el of headings) {
      if (utils.isHiddenElement(el)) continue;
      const text = utils.getVisibleInlineText
        ? utils.getVisibleInlineText(el)
        : utils.cleanInlineText(el.textContent || '');
      if (text.length < 3 || text.length > 140) continue;
      if (
        /^(careers|jobs|open positions|single position|position details?|job details?|job description|overview|responsibilities|qualifications|requirements|apply now|apply here|join us|sign in|log in|menu|search|about the job|about the company|more jobs|similar jobs|set alert.*|insights about.*|people you can reach out.*|use ai to assess.*|\d+\s+notifications?)$/i.test(
          text
        )
      ) {
        continue;
      }

      let score = 0;
      const tag = (el.tagName || '').toUpperCase();
      if (tag === 'H1') score += 40;
      else if (tag === 'H2') score += 18;
      else score += 12;

      if (el.closest && el.closest('main, article, [role="main"]')) score += 20;
      if (isInsideChrome(el)) score -= 35;

      const cls = `${el.className || ''} ${el.id || ''} ${el.getAttribute('data-testid') || ''} ${el.getAttribute('data-test-id') || ''}`;
      if (/job[-_]?title|position[-_]?title|role[-_]?title|posting[-_]?title|positionTitle|jobTitle/i.test(cls)) score += 26;
      else if (/job|role|position|posting|title/i.test(cls)) score += 16;
      if (/logo|brand|site|nav|cookie|modal|sr-only|visually-hidden/i.test(cls)) score -= 45;

      // Visual prominence bonus in live browser DOM (large hero heading beats small widget heading)
      try {
        const win = doc.defaultView;
        if (win && typeof win.getComputedStyle === 'function') {
          const fs = parseFloat(win.getComputedStyle(el).fontSize || '0');
          if (fs >= 24) score += 16;
          else if (fs >= 19) score += 8;
        }
      } catch (_) {
        // ignore
      }

      // Prefer typical job title lengths (8..80 chars)
      if (text.length >= 6 && text.length <= 85) score += 10;

      candidates.push({ el, text, score });
    }

    candidates.sort((a, b) => b.score - a.score);
    return candidates[0] || null;
  }

  function findBestCompany(doc, pageUrl, utils) {
    // 1. Explicit company / employer DOM nodes
    const explicitSelectors = [
      '[data-testid*="company" i]',
      '[data-test*="employer" i]',
      '[class*="company-name" i]',
      '[class*="companyName" i]',
      '[class*="employer-name" i]',
      '[itemprop="hiringOrganization"]'
    ];
    for (const sel of explicitSelectors) {
      const el = doc.querySelector(sel);
      if (el && !utils.isHiddenElement(el)) {
        const text = utils.cleanInlineText(el.textContent || '').replace(/^at\s+/i, '').trim();
        if (text.length >= 2 && text.length <= 60 && !/^(company|about us|careers|jobs)$/i.test(text)) {
          return { value: text, confidence: 0.72 };
        }
      }
    }

    // 2. Header logo alt text
    const logoImgs = Array.from(doc.querySelectorAll('header img[alt], nav img[alt], .logo img[alt], a[class*="logo" i] img[alt]'));
    for (const img of logoImgs) {
      if (utils.isHiddenElement(img)) continue;
      const raw = utils.cleanInlineText(img.getAttribute('alt') || '')
        .replace(/\b(?:company\s+)?(?:logo|icon|wordmark|careers|jobs|home)\b/gi, '')
        .replace(/^[\s\-–—|:]+|[\s\-–—|:]+$/g, '')
        .trim();
      if (raw.length >= 2 && raw.length <= 50) {
        return { value: raw, confidence: 0.62 };
      }
    }

    // 3. Domain heuristic
    try {
      const u = new URL(pageUrl);
      const fromDomain = utils.companyFromDomain(u.hostname, u.pathname);
      if (fromDomain) {
        return { value: fromDomain, confidence: 0.50 };
      }
    } catch (_) {
      // ignore
    }

    // 4. Footer copyright notice
    const footer = doc.querySelector('footer');
    if (footer) {
      const footerText = utils.cleanInlineText(footer.textContent || '');
      const copyMatch = footerText.match(/(?:©|copyright)\s*(?:\d{4}(?:\s*[-–]\s*\d{4})?)?\s*([A-Z][A-Za-z0-9&.,' -]{1,40}?)(?:\.|,?\s*all rights|\s*\||$)/i);
      if (copyMatch && copyMatch[1]) {
        const cleaned = copyMatch[1].replace(/\s+(?:inc\.?|ltd\.?|llc\.?|corp\.?)$/i, '').trim();
        if (cleaned.length >= 2 && cleaned.length <= 45) {
          return { value: cleaned, confidence: 0.45 };
        }
      }
    }

    return { value: '', confidence: 0 };
  }

  function findBestLocation(doc, titleEl, utils) {
    const candidates = [];

    const locSelectors = [
      '[data-testid*="location" i]',
      '[data-test*="location" i]',
      '[data-automation-id*="location" i]',
      '[aria-label*="location" i]',
      '[class*="job-location" i]',
      '[class*="jobLocation" i]',
      '[class*="location" i]',
      '[itemprop="jobLocation"]'
    ];

    const seen = new Set();
    for (const sel of locSelectors) {
      const els = Array.from(doc.querySelectorAll(sel));
      for (const el of els) {
        if (seen.has(el) || utils.isHiddenElement(el)) continue;
        seen.add(el);
        if (el.closest && el.closest('nav, footer, form')) continue;

        const text = utils.normalizeLocation(el.textContent || '');
        if (text.length < 2 || text.length > 90) continue;
        if (NOISE_LOCATION_RE.test(text)) continue;

        let score = 30;
        if (LOCATION_CUE_RE.test(text)) score += 25;
        if (/,/.test(text)) score += 10;
        if (text.split(/\s+/).length <= 7) score += 10;
        if (el.children && el.children.length > 4) score -= 25;

        candidates.push({ text, score });
      }
    }

    // Location chips marked by a map-pin icon (e.g. FontAwesome fa-map-marker, Bootstrap bi-geo-alt)
    const pinIcons = Array.from(
      doc.querySelectorAll(
        'i[class*="map-marker" i], i[class*="location-dot" i], i[class*="map-pin" i], i[class*="geo-alt" i], span[class*="map-marker" i], svg[class*="map-pin" i]'
      )
    );
    for (const icon of pinIcons) {
      const parent = icon.parentElement;
      if (!parent || seen.has(parent) || utils.isHiddenElement(parent)) continue;
      if (parent.closest && parent.closest('nav, footer, form')) continue;
      if (parent.children && parent.children.length > 3) continue;
      seen.add(parent);
      const text = utils.normalizeLocation(
        utils.getVisibleInlineText ? utils.getVisibleInlineText(parent) : parent.textContent || ''
      );
      if (text.length < 2 || text.length > 80) continue;
      if (NOISE_LOCATION_RE.test(text)) continue;
      let score = 58;
      if (LOCATION_CUE_RE.test(text)) score += 12;
      candidates.push({ text, score });
    }

    // Scan concise metadata chips near the title element
    if (titleEl && titleEl.parentElement) {
      const headerBox = titleEl.parentElement.parentElement || titleEl.parentElement;
      const chips = Array.from(headerBox.querySelectorAll('span, li, p, div, dd'));
      for (const el of chips) {
        if (el === titleEl || el.contains(titleEl) || utils.isHiddenElement(el)) continue;
        if (el.children && el.children.length > 2) continue;
        const text = utils.normalizeLocation(el.textContent || '');
        if (text.length < 3 || text.length > 75) continue;
        if (NOISE_LOCATION_RE.test(text)) continue;

        if (LOCATION_CUE_RE.test(text) || /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?),\s*[A-Z]{2,}/.test(text)) {
          candidates.push({ text, score: 42 });
        }
      }
    }

    // Explicit "Location: ..." / "מיקום: ..." text pattern in page body (top portion)
    const bodyText = utils.cleanMultilineText((doc.body && doc.body.textContent) || '').slice(0, 3500);
    const labelMatch = bodyText.match(/(?:^|\n)\s*(?:Work\s+Location|Location|מיקום(?:\s+המשרה)?|אזור(?:\s+המשרה)?)\s*[:|-]\s*([^\n]{2,70})/i);
    if (labelMatch && labelMatch[1]) {
      const normalized = utils.normalizeLocation(labelMatch[1]);
      if (normalized && !NOISE_LOCATION_RE.test(normalized)) {
        candidates.push({ text: normalized, score: 46 });
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    if (!candidates[0]) return { value: '', confidence: 0 };
    return {
      value: candidates[0].text,
      confidence: candidates[0].score >= 50 ? 0.76 : 0.62
    };
  }

  function cloneAndPruneDescription(el) {
    const clone = el.cloneNode(true);
    const pruneSelectors = [
      'script',
      'style',
      'noscript',
      'nav',
      'footer',
      'aside',
      'form',
      '[role="navigation"]',
      '[role="complementary"]',
      '[class*="cookie" i]',
      '[id*="cookie" i]',
      '[class*="apply-form" i]',
      '[class*="application-form" i]',
      '[class*="apply-section" i]',
      '[class*="application-section" i]',
      '[class*="job-apply" i]',
      '[class*="job-form" i]',
      '[class*="form-builder" i]',
      '[class*="formbuilder" i]',
      '[class*="formgenerator" i]',
      '[class*="hbspt-form" i]',
      '[class*="hs-form" i]',
      '[class*="typeform" i]',
      '[class*="jotform" i]',
      '[class*="spinner" i]',
      '[aria-busy="true"]',
      '[id*="application" i]',
      '[class*="similar-jobs" i]',
      '[class*="related-jobs" i]',
      '[class~="share"]',
      '[class*="share-" i]',
      '[class*="-share" i]',
      '[id*="share" i]',
      '[class*="social" i]',
      '[class*="breadcrumb" i]',
      '[class*="allJobs" i]',
      '[class*="all-jobs" i]',
      '[data-qa*="allJobs" i]',
      '[class*="back-to-" i]',
      '[aria-label*="הגשת מועמדות"]',
      '[aria-label*="העלאת קורות חיים"]',
      '[aria-label*="טופס הגשה"]',
      '[aria-label*="application form" i]',
      '[aria-label*="apply for this" i]'
    ];
    for (const sel of pruneSelectors) {
      const nodes = clone.querySelectorAll(sel);
      for (const n of nodes) {
        if (n.parentNode) n.parentNode.removeChild(n);
      }
    }
    // Remove form field / CV-upload <label> wrappers that sit outside <form>
    const labels = clone.querySelectorAll('label');
    for (const lbl of labels) {
      if (lbl.querySelector('input, select, textarea') && lbl.parentNode) {
        lbl.parentNode.removeChild(lbl);
      }
    }
    return clone;
  }

  const UI_BOILERPLATE_LINE_RE = /^(?:share (?:this )?(?:position|job|role|opening|opportunity)|(?:back to )?(?:all )?(?:open )?(?:jobs|positions|careers|roles)|(?:view|see) all (?:open )?(?:jobs|positions|openings)|<\s*back|apply (?:now|here|for this (?:job|position|role))|upload (?:your )?(?:cv|resume).*|loading form[….]*|view our privacy policy|for information about our privacy policy.*|copyright\s*©?.*|©\s*\d{0,4}\s*.*all rights reserved.*|הגשת מועמדות|הגש(?:\/י)? מועמדות|שליחת מועמדות|העלאת קורות חיים|צרף(?:\/י)? קורות חיים|שיתוף משרה|כל המשרות|חזרה למשרות)$/i;

  function stripDescriptionBoilerplate(text) {
    if (!text) return '';
    return text
      .split('\n')
      .filter((line) => !UI_BOILERPLATE_LINE_RE.test(line.trim()))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function scoreDescriptionElement(el, utils) {
    if (!el || utils.isHiddenElement(el)) return -1;
    const tag = (el.tagName || '').toUpperCase();
    if (['BODY', 'HTML', 'HEAD', 'NAV', 'HEADER', 'FOOTER', 'FORM', 'ASIDE'].includes(tag)) return -1;

    const text = utils.cleanInlineText(el.textContent || '');
    const len = text.length;
    if (len < 150 || len > 35000) return -1;

    // Calculate link text density (high link density = job listing directory or navbar, not a description)
    const links = Array.from(el.querySelectorAll('a'));
    let linkLen = 0;
    for (const a of links) {
      linkLen += (a.textContent || '').trim().length;
    }
    const linkDensity = linkLen / Math.max(len, 1);
    if (linkDensity > 0.35) return -1;

    let score = 0;

    // Count job-description section keyword hits
    let cueHits = 0;
    for (const re of JOB_SECTION_CUES) {
      if (re.test(text)) cueHits += 1;
    }
    score += cueHits * 14;

    // Structural richness: lists & paragraphs
    const listItems = el.querySelectorAll('li').length;
    const paragraphs = el.querySelectorAll('p').length;
    score += Math.min(listItems, 20) * 2.5;
    score += Math.min(paragraphs, 12) * 3;

    // Semantic class/id/attr bonus
    const attrStr = `${el.className || ''} ${el.id || ''} ${el.getAttribute('data-testid') || ''}`;
    if (/job[-_]?desc|posting[-_]?desc|description|job[-_]?details|job[-_]?content|role[-_]?desc|job[-_]?body/i.test(attrStr)) {
      score += 35;
    } else if (/\b(?:content|prose|rte|rich[-_]?text|entry[-_]?content|page[-_]?content|article[-_]?body)\b/i.test(attrStr)) {
      score += 14;
    }
    if (/sidebar|related|similar|recommend|footer|header|nav|apply[-_]?form|job[-_]?apply|modal|cookie|formgenerator|form-builder/i.test(attrStr)) {
      score -= 60;
    }
    if (tag === 'MAIN' || tag === 'ARTICLE') {
      score += 10;
    }

    // Prefer focused description blocks over outer page wrappers that also contain forms, footer, hero h1, multiple sections, or share widgets
    if (el.querySelector('form')) score -= 24;
    if (el.querySelector('input[type="file"], [aria-label*="הגשת מועמדות"], [aria-label*="application form" i]')) score -= 18;
    if (el.querySelector('[role="main"]')) score -= 20;
    if (el.querySelector('footer')) score -= 24;
    if (el.querySelector('h1')) score -= 10;
    if (el.querySelectorAll('section').length >= 2) score -= 14;
    if (el.querySelector('[class~="share"], [class*="share-" i], [class*="breadcrumb" i], [class*="formgenerator" i], [class*="spinner" i], [aria-busy="true"]')) {
      score -= 12;
    }

    // Sweet-spot length bonus (400..12000 chars)
    if (len >= 400 && len <= 12000) score += 20;
    else if (len > 12000) score -= 10;

    // Mild preference for tighter containers over huge wrapper divs
    const descendantCount = el.querySelectorAll('*').length;
    if (descendantCount > 450) score -= 18;

    return score;
  }

  function findBestDescription(doc, utils) {
    const selectors = [
      '[data-testid*="description" i]',
      '[class*="description" i]',
      '[id*="description" i]',
      '[class*="job-detail" i]',
      '[class*="jobDetail" i]',
      '[class*="job-content" i]',
      '[class*="posting" i]',
      'article',
      'main',
      '[role="main"]',
      'section',
      'div'
    ];

    const seen = new Set();
    let bestEl = null;
    let bestScore = 15; // minimum bar

    for (const sel of selectors) {
      const els = Array.from(doc.querySelectorAll(sel));
      for (const el of els) {
        if (seen.has(el)) continue;
        seen.add(el);
        const s = scoreDescriptionElement(el, utils);
        if (s > bestScore) {
          bestScore = s;
          bestEl = el;
        }
      }
    }

    if (!bestEl) return { value: '', confidence: 0 };

    const pruned = cloneAndPruneDescription(bestEl);
    const readable = stripDescriptionBoilerplate(utils.htmlToReadableText(pruned, doc));
    if (!readable || readable.length < 80) {
      return { value: '', confidence: 0 };
    }

    return {
      value: readable,
      confidence: bestScore >= 70 ? 0.78 : 0.64
    };
  }

  function extractHeuristic(doc, pageUrl) {
    const utils = ns.textUtils;
    const titleHit = findBestTitle(doc, utils);
    const companyHit = findBestCompany(doc, pageUrl, utils);
    const locationHit = findBestLocation(doc, titleHit ? titleHit.el : null, utils);
    const descHit = findBestDescription(doc, utils);
    const roleId = utils.extractRoleId(
      `${titleHit ? titleHit.text : ''}\n${descHit.value.slice(0, 1200)}`,
      pageUrl
    );

    return {
      source: 'heuristic',
      confidence: {
        company: companyHit.confidence,
        roleTitle: titleHit ? (titleHit.score >= 55 ? 0.78 : 0.65) : 0,
        roleId: roleId ? 0.6 : 0,
        jobLink: pageUrl ? 0.5 : 0,
        description: descHit.confidence,
        location: locationHit.confidence
      },
      fields: {
        company: companyHit.value,
        roleTitle: titleHit ? titleHit.text : '',
        roleId,
        jobLink: utils.cleanJobUrl(pageUrl, pageUrl),
        description: descHit.value,
        location: locationHit.value
      }
    };
  }

  ns.extractors.extractHeuristic = extractHeuristic;
})(globalThis);
