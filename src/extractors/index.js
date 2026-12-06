(function (root) {
  'use strict';

  const ns = (root.__SNAPJOB__ = root.__SNAPJOB__ || {});
  ns.extractors = ns.extractors || {};

  const FIELDS = ['company', 'roleTitle', 'roleId', 'jobLink', 'description', 'location'];

  function extractJobFromDocument(doc, pageUrl) {
    const utils = ns.textUtils;
    const url = pageUrl || (doc && doc.location ? doc.location.href : '');

    const adapterRes = ns.extractors.extractWithAdapter ? ns.extractors.extractWithAdapter(doc, url) : null;
    const jsonLdRes = ns.extractors.extractJsonLd ? ns.extractors.extractJsonLd(doc, url) : null;
    const metaRes = ns.extractors.extractMeta ? ns.extractors.extractMeta(doc, url) : null;
    const heuristicRes = ns.extractors.extractHeuristic ? ns.extractors.extractHeuristic(doc, url) : null;

    // SPA Staleness Safeguard:
    // On single-page apps (e.g. LinkedIn search split-pane, Workday), <head> JSON-LD can lag
    // behind the currently visible job. Detect disagreement with visible title and downgrade stale JSON-LD.
    let jsonLdStale = false;
    if (jsonLdRes && jsonLdRes.fields.roleTitle) {
      const visibleTitle =
        (adapterRes && adapterRes.fields.roleTitle) ||
        (heuristicRes && heuristicRes.fields.roleTitle) ||
        '';
      if (visibleTitle) {
        const sim = utils.textSimilarity(jsonLdRes.fields.roleTitle, visibleTitle);
        if ((adapterRes && adapterRes.isSpaAdapter && sim < 0.45) || sim < 0.22) {
          jsonLdStale = true;
          for (const f of FIELDS) {
            if (jsonLdRes.confidence[f] > 0) {
              jsonLdRes.confidence[f] = Math.min(jsonLdRes.confidence[f], 0.35);
            }
          }
        }
      }
    }

    const layers = [adapterRes, jsonLdRes, heuristicRes, metaRes].filter(Boolean);

    const merged = {
      company: '',
      roleTitle: '',
      roleId: '',
      jobLink: '',
      description: '',
      location: ''
    };
    const chosenSources = {};
    const fieldConfidences = {};

    for (const field of FIELDS) {
      let bestVal = '';
      let bestConf = 0;
      let bestSrc = '';

      for (const layer of layers) {
        const val = layer.fields && layer.fields[field] ? String(layer.fields[field]).trim() : '';
        let conf = (layer.confidence && layer.confidence[field]) || 0;
        if (!val || conf <= 0) continue;

        // Avoid tiny description snippets beating rich descriptions
        if (field === 'description' && val.length < 80 && bestVal.length >= 120) {
          continue;
        }

        if (conf > bestConf) {
          bestConf = conf;
          bestVal = val;
          bestSrc = layer.source;
        }
      }

      merged[field] = bestVal;
      chosenSources[field] = bestSrc || 'none';
      fieldConfidences[field] = bestConf;
    }

    // Final cleanups & fallbacks
    if (!merged.jobLink && url) {
      merged.jobLink = utils.cleanJobUrl(url, url);
      chosenSources.jobLink = 'location';
    }

    if (!merged.roleId) {
      const detectedId = utils.extractRoleId(
        `${merged.roleTitle}\n${merged.description.slice(0, 1500)}`,
        merged.jobLink
      );
      if (detectedId) {
        merged.roleId = detectedId;
        chosenSources.roleId = 'pattern';
      }
    }

    merged.company = utils.cleanCompanyName(merged.company);
    merged.roleTitle = utils.stripCompanyFromTitle
      ? utils.stripCompanyFromTitle(merged.roleTitle, merged.company)
      : utils.cleanInlineText(merged.roleTitle);
    merged.roleId = utils.cleanInlineText(merged.roleId);
    merged.location = utils.normalizeLocation(merged.location);
    merged.description = utils.cleanMultilineText(merged.description);

    // Frame quality score (used when comparing top-level page vs embedded ATS iframe)
    let frameScore = 0;
    if (merged.roleTitle) frameScore += 25 * (fieldConfidences.roleTitle || 0.5);
    if (merged.company) frameScore += 20 * (fieldConfidences.company || 0.5);
    if (merged.location) frameScore += 15 * (fieldConfidences.location || 0.5);
    if (merged.description) {
      const lenFactor = merged.description.length >= 250 ? 1 : 0.45;
      frameScore += 40 * (fieldConfidences.description || 0.5) * lenFactor;
    }
    if (adapterRes) frameScore += 12;
    if (jsonLdRes && !jsonLdStale) frameScore += 10;

    return {
      job: merged,
      meta: {
        sources: chosenSources,
        confidences: fieldConfidences,
        frameScore: Math.round(frameScore * 100) / 100,
        jsonLdStale,
        pageUrl: url
      }
    };
  }

  ns.extractors.extractJobFromDocument = extractJobFromDocument;
})(globalThis);
