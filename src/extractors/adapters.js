(function (root) {
  'use strict';

  const ns = (root.__SNAPJOB__ = root.__SNAPJOB__ || {});
  ns.extractors = ns.extractors || {};

  function firstText(rootEl, selectors, utils) {
    if (!rootEl) return '';
    for (const sel of selectors) {
      const el = rootEl.querySelector(sel);
      if (el && !utils.isHiddenElement(el)) {
        const txt = utils.getVisibleInlineText
          ? utils.getVisibleInlineText(el)
          : utils.cleanInlineText(el.textContent || '');
        if (txt) return txt;
      }
    }
    return '';
  }

  function firstHtmlText(rootEl, selectors, doc, utils) {
    if (!rootEl) return '';
    for (const sel of selectors) {
      const el = rootEl.querySelector(sel);
      if (el && !utils.isHiddenElement(el)) {
        const txt = utils.htmlToReadableText(el, doc);
        if (txt && txt.length >= 30) return txt;
      }
    }
    return '';
  }

  function buildAdapterResult(name, fields, overrides) {
    const o = overrides || {};
    return {
      source: `adapter:${name}`,
      isSpaAdapter: Boolean(o.isSpaAdapter),
      confidence: {
        company: fields.company ? (o.company ?? 0.96) : 0,
        roleTitle: fields.roleTitle ? (o.roleTitle ?? 0.96) : 0,
        roleId: fields.roleId ? (o.roleId ?? 0.94) : 0,
        jobLink: fields.jobLink ? (o.jobLink ?? 0.97) : 0,
        description:
          fields.description && fields.description.length >= 60
            ? (o.description ?? 0.96)
            : fields.description
              ? 0.72
              : 0,
        location: fields.location ? (o.location ?? 0.95) : 0
      },
      fields
    };
  }

  const ADAPTERS = [
    // 1. LinkedIn (new SDUI React DOM + classic Ember DOM + standalone/split-pane/guest views)
    {
      name: 'linkedin',
      match: (host) => /(^|\.)linkedin\.com$/i.test(host),
      extract: (doc, pageUrl, utils) => {
        const lazyCols = Array.from(doc.querySelectorAll('[data-testid="lazy-column"]'));
        const sduiDetailsCol =
          lazyCols.find(
            (col) =>
              col.querySelector('[componentkey^="JobDetails"]') ||
              Array.from(col.querySelectorAll('h2, h3')).some((h) =>
                /^about the job$/i.test(utils.cleanInlineText(h.textContent || ''))
              )
          ) ||
          lazyCols[0] ||
          null;

        const scope =
          sduiDetailsCol ||
          doc.querySelector('.jobs-search__job-details--wrapper') ||
          doc.querySelector('.jobs-details__main-content') ||
          doc.querySelector('.scaffold-layout__detail') ||
          doc;

        // Parse LinkedIn <title> ("<Role> | <Company> | LinkedIn") as a clean structural backup
        const titleParts = utils
          .cleanInlineText(doc.title || '')
          .replace(/^\(\d+\+?\)\s*/, '')
          .split(/\s*\|\s*/)
          .map((s) => s.trim())
          .filter((s) => s && !/^linkedin$/i.test(s));
        const titleFallbackRole = titleParts.length >= 2 ? titleParts[0] : '';
        const titleFallbackCompany = titleParts.length >= 2 ? titleParts[1] : '';

        // Identify the new-SDUI top card (child block containing primary /company/ link before "About the job")
        let sduiTopCard = null;
        if (scope && scope.children && scope.children.length > 0) {
          sduiTopCard =
            Array.from(scope.children).find(
              (ch) =>
                ch.querySelector('a[href*="/company/"]') &&
                !/^about the company$/i.test(utils.cleanInlineText(ch.textContent || ''))
            ) || null;
        }
        if (!sduiTopCard) {
          const firstCompLink = scope.querySelector('a[href*="/company/"]');
          if (firstCompLink) {
            let p = firstCompLink.parentElement;
            while (p && p !== scope && p.parentElement && p.parentElement !== scope) {
              if (p.querySelectorAll('p').length >= 2) break;
              p = p.parentElement;
            }
            sduiTopCard = p;
          }
        }

        // --- Company ---
        let company = firstText(
          scope,
          [
            '.job-details-jobs-unified-top-card__company-name a',
            '.job-details-jobs-unified-top-card__company-name',
            '.jobs-unified-top-card__company-name a',
            '.jobs-unified-top-card__company-name',
            'a.topcard__org-name-link',
            '.topcard__flavor--black-link'
          ],
          utils
        );

        if (!company && sduiTopCard) {
          const compLinks = Array.from(sduiTopCard.querySelectorAll('a[href*="/company/"]'));
          for (const a of compLinks) {
            const txt = utils.cleanInlineText(a.textContent || '');
            if (txt && txt.length >= 2 && txt.length <= 100) {
              company = txt;
              break;
            }
          }
        }
        if (!company) company = titleFallbackCompany;

        // --- Role Title ---
        const LI_NOISE_HEADING_RE = /^(use ai to assess|how you fit|people you can reach out|about the job|about the company|set alert|insights about|more jobs|similar jobs|\d+\s+notifications?)$/i;

        let roleTitle = firstText(
          scope,
          [
            '.job-details-jobs-unified-top-card__job-title h1',
            '.job-details-jobs-unified-top-card__job-title a',
            '.job-details-jobs-unified-top-card__job-title',
            '.jobs-unified-top-card__job-title',
            'h1.top-card-layout__title',
            'h1.t-24',
            'h1'
          ],
          utils
        );
        if (LI_NOISE_HEADING_RE.test(roleTitle)) roleTitle = '';

        if (!roleTitle && sduiTopCard) {
          const paragraphs = Array.from(sduiTopCard.querySelectorAll('p'));
          for (const p of paragraphs) {
            if (utils.isHiddenElement(p)) continue;
            const txt = utils.cleanInlineText(p.textContent || '');
            if (!txt || txt.length < 3 || txt.length > 140) continue;
            if (company && txt.toLowerCase() === company.toLowerCase()) continue;
            if (p.querySelector('a[href*="/company/"]')) continue;
            if (/[·•]/.test(txt) && /\b(ago|applicant|clicked apply|reposted|promoted)\b/i.test(txt)) continue;
            if (/^responses managed/i.test(txt)) continue;
            if (LI_NOISE_HEADING_RE.test(txt)) continue;
            roleTitle = txt;
            break;
          }
        }
        if (!roleTitle) roleTitle = titleFallbackRole;

        // --- Location & Work Type ---
        let location = firstText(
          scope,
          [
            '.job-details-jobs-unified-top-card__primary-description-container .tvm__text--low-emphasis',
            '.job-details-jobs-unified-top-card__tertiary-description-container .tvm__text--low-emphasis',
            '.jobs-unified-top-card__bullet',
            'span.topcard__flavor--bullet'
          ],
          utils
        );

        if (!location && sduiTopCard) {
          const paragraphs = Array.from(sduiTopCard.querySelectorAll('p'));
          for (const p of paragraphs) {
            const txt = utils.cleanInlineText(p.textContent || '');
            if (!txt || !/[·•]/.test(txt)) continue;
            if (/\b(ago|applicant|clicked apply|reposted|promoted)\b/i.test(txt)) {
              const firstPart = utils.cleanInlineText(txt.split(/[·•]/)[0] || '');
              if (firstPart && firstPart.length >= 2 && firstPart.length <= 90) {
                location = firstPart;
                break;
              }
            }
          }
        }

        // Append work-type badge (Remote / Hybrid / On-site) from classic or SDUI top card pills
        let workType = '';
        const classicWorkTypeText = firstText(
          scope,
          [
            '.job-details-jobs-unified-top-card__job-insight--highlight',
            '.job-details-preferences-and-skills__pill'
          ],
          utils
        );
        if (classicWorkTypeText) {
          const m = classicWorkTypeText.match(/\b(Remote|Hybrid|On-site)\b/i);
          if (m) workType = m[1];
        }
        if (!workType && sduiTopCard) {
          const pills = Array.from(sduiTopCard.querySelectorAll('a, button, span, li'));
          for (const el of pills) {
            if (el.children && el.children.length > 2) continue;
            const txt = utils.cleanInlineText(el.textContent || '');
            const m = txt.match(/^(Remote|Hybrid|On-site)$/i);
            if (m) {
              workType = m[1];
              break;
            }
          }
        }
        if (workType) {
          if (location && !location.toLowerCase().includes(workType.toLowerCase())) {
            location = `${location} (${workType})`;
          } else if (!location) {
            location = workType;
          }
        }

        // --- Description ---
        // 1. Classic LinkedIn containers
        let description = firstHtmlText(
          scope,
          [
            '#job-details',
            '.jobs-description-content__text',
            '.jobs-description__content',
            '.show-more-less-html__markup',
            '.description__text'
          ],
          doc,
          utils
        );

        // 2. New SDUI LinkedIn: locate the card headed by "About the job"
        if (!description) {
          const headings = Array.from(scope.querySelectorAll('h2, h3'));
          const aboutHeading = headings.find((h) => /^about the job$/i.test(utils.cleanInlineText(h.textContent || '')));
          if (aboutHeading) {
            let card = aboutHeading.parentElement;
            while (
              card &&
              card !== scope &&
              card.parentElement &&
              card.parentElement !== scope &&
              !card.hasAttribute('componentkey')
            ) {
              card = card.parentElement;
            }
            if (card && card !== scope) {
              const raw = utils.htmlToReadableText(card, doc);
              description = utils.cleanMultilineText(
                raw
                  .replace(/^About the job\s*/i, '')
                  .replace(/\n*(?:Show more|Show less|See more|See less)\s*$/i, '')
              );
            }
          }
        }

        // Resolve canonical job view URL from title link or currentJobId query param
        let jobLink = utils.cleanJobUrl(pageUrl, pageUrl);
        const titleAnchor = scope.querySelector(
          '.job-details-jobs-unified-top-card__job-title a[href*="/jobs/view/"], a[href*="/jobs/view/"]'
        );
        if (titleAnchor && titleAnchor.getAttribute('href')) {
          jobLink = utils.cleanJobUrl(titleAnchor.getAttribute('href'), pageUrl);
        }

        const roleId = utils.extractRoleId(description, jobLink);

        return buildAdapterResult(
          'linkedin',
          { company, roleTitle, roleId, jobLink, description, location: utils.normalizeLocation(location) },
          { isSpaAdapter: true }
        );
      }
    },

    // 2. Greenhouse (hosted boards & embedded iframes)
    {
      name: 'greenhouse',
      match: (host, doc) =>
        /greenhouse\.io$/i.test(host) || Boolean(doc.querySelector('#grnhse_app, .job__title, .app-title')),
      extract: (doc, pageUrl, utils) => {
        const roleTitle = firstText(doc, ['.job__title h1', 'h1.app-title', '.app-title', 'h1'], utils);
        let company = firstText(doc, ['.company-name', '.job__company', 'header .logo img'], utils);
        if (company) {
          company = company.replace(/^at\s+/i, '').trim();
        }
        if (!company) {
          const logoImg = doc.querySelector('.logo img[alt], header img[alt]');
          if (logoImg) company = utils.cleanInlineText(logoImg.getAttribute('alt') || '').replace(/\s+logo$/i, '');
        }
        const location = utils.normalizeLocation(
          firstText(doc, ['.job__location', '.location', '[class*="location"]'], utils)
        );
        const description = firstHtmlText(
          doc,
          ['.job__description', '#content', '.content-intro', 'main'],
          doc,
          utils
        );
        const roleId = utils.extractRoleId(description, pageUrl);
        return buildAdapterResult('greenhouse', {
          company,
          roleTitle,
          roleId,
          jobLink: utils.cleanJobUrl(pageUrl, pageUrl),
          description,
          location
        });
      }
    },

    // 3. Lever
    {
      name: 'lever',
      match: (host) => /(^|\.)lever\.co$/i.test(host),
      extract: (doc, pageUrl, utils) => {
        const roleTitle = firstText(doc, ['.posting-headline h2', '.posting-headline h1', 'h2', 'h1'], utils);
        const location = utils.normalizeLocation(
          firstText(doc, ['.posting-categories .location', '.location', '.workplaceTypes'], utils)
        );
        const workplace = firstText(doc, ['.posting-categories .workplaceTypes'], utils);
        const fullLocation =
          workplace && location && !location.toLowerCase().includes(workplace.toLowerCase())
            ? `${location} (${workplace})`
            : location || workplace;

        let company = '';
        const logoImg = doc.querySelector('.main-header-logo img[alt], header img[alt]');
        if (logoImg) {
          company = utils.cleanInlineText(logoImg.getAttribute('alt') || '').replace(/\s+logo$/i, '');
        }
        if (!company) {
          try {
            const u = new URL(pageUrl);
            company = utils.companyFromDomain(u.hostname, u.pathname);
          } catch (_) {
            // ignore
          }
        }

        // Gather all posting description sections (excluding application form)
        const sections = Array.from(doc.querySelectorAll('.section-wrapper .section[data-qa="job-description"], .posting-page .section'));
        let description = '';
        if (sections.length > 0) {
          const parts = [];
          for (const sec of sections) {
            if (sec.querySelector('form, .application-form, .postings-btn-wrapper')) continue;
            const txt = utils.htmlToReadableText(sec, doc);
            if (txt) parts.push(txt);
          }
          description = utils.cleanMultilineText(parts.join('\n\n'));
        }
        if (!description) {
          description = firstHtmlText(doc, ['[data-qa="job-description"]', '.content', 'main'], doc, utils);
        }

        const roleId = utils.extractRoleId(description, pageUrl);
        return buildAdapterResult('lever', {
          company,
          roleTitle,
          roleId,
          jobLink: utils.cleanJobUrl(pageUrl, pageUrl),
          description,
          location: utils.normalizeLocation(fullLocation)
        });
      }
    },

    // 4. Workday (myworkdayjobs.com — dynamic SPA with stable data-automation-id attributes)
    {
      name: 'workday',
      match: (host) => /myworkdayjobs\.com$/i.test(host),
      extract: (doc, pageUrl, utils) => {
        const roleTitle = firstText(
          doc,
          ['[data-automation-id="jobPostingHeader"]', 'h2[data-automation-id="jobPostingHeader"]', 'h1', 'h2'],
          utils
        );
        const location = utils.normalizeLocation(
          firstText(
            doc,
            [
              '[data-automation-id="locations"] dd',
              '[data-automation-id="locations"]',
              '[data-automation-id="location"]'
            ],
            utils
          )
        );
        const reqIdRaw = firstText(
          doc,
          ['[data-automation-id="requisitionId"] dd', '[data-automation-id="requisitionId"]'],
          utils
        );
        const roleId = reqIdRaw
          ? reqIdRaw.replace(/^(?:job\s*)?requisition\s*id\s*:?\s*/i, '').trim()
          : utils.extractRoleId('', pageUrl);

        const description = firstHtmlText(
          doc,
          ['[data-automation-id="jobPostingDescription"]', '[data-automation-id="job-posting-details"]'],
          doc,
          utils
        );

        let company = '';
        const logoImg = doc.querySelector('[data-automation-id="headerLogo"] img[alt], header img[alt]');
        if (logoImg) {
          company = utils.cleanInlineText(logoImg.getAttribute('alt') || '').replace(/\s+logo$/i, '');
        }
        if (!company) {
          try {
            const u = new URL(pageUrl);
            company = utils.companyFromDomain(u.hostname, u.pathname);
          } catch (_) {
            // ignore
          }
        }

        return buildAdapterResult(
          'workday',
          {
            company,
            roleTitle,
            roleId,
            jobLink: utils.cleanJobUrl(pageUrl, pageUrl),
            description,
            location
          },
          { isSpaAdapter: true }
        );
      }
    },

    // 5. Ashby
    {
      name: 'ashby',
      match: (host) => /ashbyhq\.com$/i.test(host),
      extract: (doc, pageUrl, utils) => {
        const roleTitle = firstText(doc, ['h1.ashby-job-posting-heading', 'h1'], utils);
        const location = utils.normalizeLocation(
          firstText(
            doc,
            [
              '.ashby-job-posting-left-pane [class*="location"]',
              '[data-testid="job-location"]',
              '.ashby-job-posting-brief-details'
            ],
            utils
          )
        );
        const description = firstHtmlText(
          doc,
          ['[data-testid="job-posting-description"]', '.ashby-job-posting-brief-description', 'article', 'main'],
          doc,
          utils
        );
        let company = '';
        try {
          const u = new URL(pageUrl);
          company = utils.companyFromDomain(u.hostname, u.pathname);
        } catch (_) {
          // ignore
        }
        const roleId = utils.extractRoleId(description, pageUrl);
        return buildAdapterResult('ashby', {
          company,
          roleTitle,
          roleId,
          jobLink: utils.cleanJobUrl(pageUrl, pageUrl),
          description,
          location
        });
      }
    },

    // 6. Comeet / Spark Hire Recruit (very common for Israeli / Tel Aviv tech career sites)
    {
      name: 'comeet',
      match: (host, doc) =>
        /comeet\.(com|co)$/i.test(host) ||
        Boolean(doc.querySelector('.comeet-position-name, .position-page, [ng-controller*="Position"], [ng-app="comeetCareers"]')),
      extract: (doc, pageUrl, utils) => {
        const roleTitle = firstText(
          doc,
          [
            'h1[data-qa="positionTitle"]',
            '[data-qa="positionNameLegacy"]',
            '.comeet-position-name',
            '.positionName',
            'h1.position-name',
            'h2.position-name',
            'h1'
          ],
          utils
        );
        const location = utils.normalizeLocation(
          firstText(
            doc,
            [
              '[data-qa="headerLocation"]',
              '[data-qa="positionDetailLocation"]',
              '.comeet-position-meta .location',
              '.positionLocation',
              '.position-location',
              '[class*="location"]'
            ],
            utils
          )
        );

        // Modern Comeet splits description & requirements into .positionInfo blocks
        // inside [data-qa="positionDescription"] and [data-qa="positionRequirements"]
        // (keeping the Apply form, social share, map, and "All Jobs" links outside .positionInfo).
        let description = '';
        const modernInfoBlocks = Array.from(
          doc.querySelectorAll('[data-qa="positionDescription"] .positionInfo, [data-qa="positionRequirements"] .positionInfo')
        ).filter((el) => !utils.isHiddenElement(el));

        if (modernInfoBlocks.length > 0) {
          const sections = [];
          for (const block of modernInfoBlocks) {
            const contentNodes = Array.from(
              block.querySelectorAll('[data-qa="descriptionFieldContent"], [data-qa="requirementFieldContent"], .userDesignedContent.company-description')
            );
            if (contentNodes.length > 0) {
              for (const contentEl of contentNodes) {
                if (utils.isHiddenElement(contentEl)) continue;
                const body = utils.htmlToReadableText(contentEl, doc);
                if (!body) continue;
                const parentRow = contentEl.parentElement;
                const headingEl = parentRow
                  ? parentRow.querySelector('[data-qa="descriptionFieldTitle"], [data-qa="requirementFieldTitle"], .positionSubTitle')
                  : null;
                const heading = headingEl && !utils.isHiddenElement(headingEl)
                  ? utils.getVisibleInlineText(headingEl)
                  : '';
                // Skip a redundant generic "Description" heading on the very first section
                const isRedundantLead = sections.length === 0 && /^description$/i.test(heading);
                if (heading && !isRedundantLead) {
                  sections.push(`${heading}\n\n${body}`);
                } else {
                  sections.push(body);
                }
              }
            } else {
              const txt = utils.htmlToReadableText(block, doc);
              if (txt) sections.push(txt);
            }
          }
          description = utils.cleanMultilineText(sections.join('\n\n'));
        }

        if (!description) {
          description = firstHtmlText(
            doc,
            ['.comeet-position-description', '.position-description', '.positionDescription', '.userDesignedContent.company-description'],
            doc,
            utils
          );
        }

        let company = firstText(doc, ['.companyName', '.company-name', '.comeet-company-name'], utils);
        if (!company) {
          try {
            const u = new URL(pageUrl);
            company = utils.companyFromDomain(u.hostname, u.pathname);
          } catch (_) {
            // ignore
          }
        }
        const roleId = utils.extractRoleId(description, pageUrl);
        return buildAdapterResult('comeet', {
          company,
          roleTitle,
          roleId,
          jobLink: utils.cleanJobUrl(pageUrl, pageUrl),
          description,
          location
        });
      }
    },

    // 7. Indeed (standalone + split-pane)
    {
      name: 'indeed',
      match: (host) => /(^|\.)indeed\./i.test(host),
      extract: (doc, pageUrl, utils) => {
        const scope =
          doc.querySelector('.jobsearch-RightPane') ||
          doc.querySelector('.jobsearch-ViewJobLayout-jobDisplay') ||
          doc;

        let roleTitle = firstText(
          scope,
          [
            'h1[data-testid="jobsearch-JobInfoHeader-title"]',
            'h2[data-testid="jobsearch-JobInfoHeader-title"]',
            '.jobsearch-JobInfoHeader-title',
            'h1'
          ],
          utils
        );
        roleTitle = roleTitle.replace(/\s*-\s*job post$/i, '').trim();

        const company = firstText(
          scope,
          [
            '[data-testid="inlineHeader-companyName"] a',
            '[data-testid="inlineHeader-companyName"]',
            '[data-company-name="true"]'
          ],
          utils
        );

        const location = utils.normalizeLocation(
          firstText(
            scope,
            [
              '[data-testid="inlineHeader-companyLocation"]',
              '[data-testid="job-location"]',
              '#jobLocationText'
            ],
            utils
          )
        );

        const description = firstHtmlText(
          scope,
          ['#jobDescriptionText', '.jobsearch-jobDescriptionText'],
          doc,
          utils
        );

        const jobLink = utils.cleanJobUrl(pageUrl, pageUrl);
        const roleId = utils.extractRoleId(description, jobLink);

        return buildAdapterResult(
          'indeed',
          { company, roleTitle, roleId, jobLink, description, location },
          { isSpaAdapter: true }
        );
      }
    },

    // 8. Glassdoor
    {
      name: 'glassdoor',
      match: (host) => /(^|\.)glassdoor\./i.test(host),
      extract: (doc, pageUrl, utils) => {
        const roleTitle = firstText(
          doc,
          ['[data-test="job-title"]', 'h1[id^="jd-job-title"]', '.JobDetails_jobTitle__Rw_gn', 'h1'],
          utils
        );
        const company = firstText(
          doc,
          ['[data-test="employer-name"]', '.EmployerProfile_employerNameHeading__bXbyr', '.EmployerProfile_employerName__Xemli'],
          utils
        );
        const location = utils.normalizeLocation(
          firstText(doc, ['[data-test="location"]', '.JobDetails_location__mSg5h'], utils)
        );
        const description = firstHtmlText(
          doc,
          ['[data-test="jobDescriptionContent"]', '.JobDetails_jobDescription__uW_fK', '.jobDescriptionContent'],
          doc,
          utils
        );
        const roleId = utils.extractRoleId(description, pageUrl);
        return buildAdapterResult(
          'glassdoor',
          {
            company,
            roleTitle,
            roleId,
            jobLink: utils.cleanJobUrl(pageUrl, pageUrl),
            description,
            location
          },
          { isSpaAdapter: true }
        );
      }
    },

    // 9. SmartRecruiters
    {
      name: 'smartrecruiters',
      match: (host) => /smartrecruiters\.com$/i.test(host),
      extract: (doc, pageUrl, utils) => {
        const roleTitle = firstText(doc, ['h1.job-title', '[data-test="job-title"]', 'h1'], utils);
        const company = firstText(doc, ['.header-logo img', '.brand-title', '[data-test="company-name"]'], utils) ||
          (() => {
            try {
              const u = new URL(pageUrl);
              return utils.companyFromDomain(u.hostname, u.pathname);
            } catch (_) {
              return '';
            }
          })();
        const location = utils.normalizeLocation(
          firstText(doc, ['spl-job-location', '.job-location', '[itemprop="jobLocation"]'], utils)
        );
        const description = firstHtmlText(
          doc,
          ['.job-sections', '[itemprop="description"]', 'main'],
          doc,
          utils
        );
        const roleId = utils.extractRoleId(description, pageUrl);
        return buildAdapterResult('smartrecruiters', {
          company,
          roleTitle,
          roleId,
          jobLink: utils.cleanJobUrl(pageUrl, pageUrl),
          description,
          location
        });
      }
    },

    // 10. Eightfold.ai PCS / PCSX (Microsoft, NVIDIA, PayPal, Starbucks, Siemens, Vodafone, Amdocs, Teva, etc.)
    {
      name: 'eightfold',
      match: (host, doc) =>
        /eightfold\.ai$/i.test(host) ||
        Boolean(doc.querySelector('#pcsx, #pcsx-data, #EFSmartApplyCustomHeaderContainer')),
      extract: (doc, pageUrl, utils) => {
        const scope = doc.querySelector('#pcsx') || doc;

        // Company name from embedded Eightfold branding/navbar JSON or domain
        let company = '';
        for (const id of ['pcsx-data', 'navbar-data']) {
          const codeEl = doc.getElementById(id);
          if (!codeEl || !codeEl.textContent) continue;
          try {
            const parsed = JSON.parse(codeEl.textContent);
            const found =
              (parsed && parsed.configs && parsed.configs.branding && parsed.configs.branding.companyName) ||
              (parsed &&
                parsed.navbarData &&
                parsed.navbarData.desktop &&
                Array.isArray(parsed.navbarData.desktop.nav_left_items) &&
                (parsed.navbarData.desktop.nav_left_items.find((i) => i && i.company_name) || {}).company_name);
            if (found) {
              company = utils.cleanCompanyName(found);
              break;
            }
          } catch (_) {
            // ignore
          }
        }
        if (!company) {
          try {
            const u = new URL(pageUrl);
            company = utils.companyFromDomain(u.hostname, u.pathname);
          } catch (_) {
            // ignore
          }
        }

        const EF_NOISE_TITLE_RE = /^(single position|job details?|job description|overview|responsibilities|qualifications|careers?|apply)$/i;

        let roleTitle = '';
        const titleSelectors = [
          '[data-test-id="position-title"]',
          '[data-testid="position-title"]',
          'h1.position-title',
          'h2.position-title',
          '[class*="position-title" i]',
          '[class*="positionTitle" i]',
          '[class*="job-title" i]',
          'h1',
          'h2'
        ];
        for (const sel of titleSelectors) {
          const els = Array.from(scope.querySelectorAll(sel));
          for (const el of els) {
            if (utils.isHiddenElement(el)) continue;
            const txt = utils.cleanInlineText(el.textContent || '');
            if (txt.length >= 3 && txt.length <= 140 && !EF_NOISE_TITLE_RE.test(txt)) {
              roleTitle = txt;
              break;
            }
          }
          if (roleTitle) break;
        }

        // Fallback to live document.title ("<Position Name> | <Company> Careers")
        if (!roleTitle && doc.title) {
          const firstSeg = utils.cleanInlineText(doc.title.split(/\s*\|\s*/)[0] || '');
          if (
            firstSeg &&
            firstSeg.length >= 3 &&
            !EF_NOISE_TITLE_RE.test(firstSeg) &&
            (!company || utils.cleanCompanyName(firstSeg).toLowerCase() !== company.toLowerCase())
          ) {
            roleTitle = firstSeg;
          }
        }

        const location = utils.normalizeLocation(
          firstText(
            scope,
            [
              '[data-test-id="position-location"]',
              '[data-testid="position-location"]',
              '[class*="position-location" i]',
              '[class*="positionLocation" i]',
              '[class*="job-location" i]'
            ],
            utils
          )
        );

        const description = firstHtmlText(
          scope,
          [
            '[data-test-id="job-description"]',
            '[data-testid="job-description"]',
            '[class*="position-job-description" i]',
            '[class*="job-description" i]',
            '[class*="jobDescription" i]'
          ],
          doc,
          utils
        );

        const roleId = utils.extractRoleId(
          firstText(scope, ['[data-test-id*="job-id" i]', '[class*="job-id" i]', '[class*="jobNumber" i]'], utils) ||
            description,
          pageUrl
        );

        return buildAdapterResult(
          'eightfold',
          {
            company,
            roleTitle,
            roleId,
            jobLink: utils.cleanJobUrl(pageUrl, pageUrl),
            description,
            location
          },
          { isSpaAdapter: true }
        );
      }
    },

    // 11. BambooHR / HiBob / iCIMS
    {
      name: 'ats-common',
      match: (host) => /(bamboohr\.com|hibob\.com|icims\.com)$/i.test(host),
      extract: (doc, pageUrl, utils) => {
        const roleTitle = firstText(doc, ['.iCIMS_Header', 'h1', 'h2'], utils);
        const location = utils.normalizeLocation(
          firstText(doc, ['.iCIMS_JobHeaderData', '[data-testid*="location"]', '[class*="location"]'], utils)
        );
        const description = firstHtmlText(
          doc,
          ['.iCIMS_JobContent', '.BambooRichText', '[class*="description"]', 'main', 'article'],
          doc,
          utils
        );
        let company = '';
        try {
          const u = new URL(pageUrl);
          company = utils.companyFromDomain(u.hostname, u.pathname);
        } catch (_) {
          // ignore
        }
        const roleId = utils.extractRoleId(description, pageUrl);
        return buildAdapterResult('ats-common', {
          company,
          roleTitle,
          roleId,
          jobLink: utils.cleanJobUrl(pageUrl, pageUrl),
          description,
          location
        }, { company: 0.78, roleTitle: 0.84, description: 0.84, location: 0.82 });
      }
    }
  ];

  function extractWithAdapter(doc, pageUrl) {
    const utils = ns.textUtils;
    let hostname = '';
    try {
      hostname = new URL(pageUrl).hostname;
    } catch (_) {
      hostname = '';
    }

    for (const adapter of ADAPTERS) {
      try {
        if (adapter.match(hostname, doc, pageUrl)) {
          const res = adapter.extract(doc, pageUrl, utils);
          if (res && Object.values(res.fields).some(Boolean)) {
            return res;
          }
        }
      } catch (_) {
        // Resiliently fall through to next layer on unexpected DOM shapes
      }
    }
    return null;
  }

  ns.extractors.extractWithAdapter = extractWithAdapter;
})(globalThis);
