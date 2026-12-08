(function (root) {
  'use strict';

  const ns = (root.__SNAPJOB__ = root.__SNAPJOB__ || {});

  function runExtraction() {
    if (!ns.extractors || typeof ns.extractors.extractJobFromDocument !== 'function') {
      return null;
    }
    const result = ns.extractors.extractJobFromDocument(document, window.location.href);
    let isTopFrame = true;
    try {
      isTopFrame = window === window.top;
    } catch (_) {
      isTopFrame = false;
    }
    return {
      job: result.job,
      meta: result.meta,
      isTopFrame,
      frameUrl: window.location.href
    };
  }

  async function deliverResult(payload) {
    const textToCopy = payload.output != null ? payload.output : payload.json;
    let copyRes = { ok: false, method: 'unavailable' };
    if (ns.clipboard && typeof ns.clipboard.copyTextToClipboard === 'function') {
      copyRes = await ns.clipboard.copyTextToClipboard(textToCopy);
    }

    if (ns.toast && typeof ns.toast.showToast === 'function') {
      ns.toast.showToast({
        copied: copyRes.ok,
        job: payload.job,
        roleDisplay: payload.roleDisplay,
        output: textToCopy,
        json: textToCopy,
        outputFormat: payload.outputFormat || 'json',
        tsvIncludeHeaders: payload.tsvIncludeHeaders,
        missing: payload.missing
      });
    }

    return copyRes;
  }

  ns.runExtraction = runExtraction;
  ns.deliverResult = deliverResult;
})(globalThis);
