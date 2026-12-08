import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const require = createRequire(import.meta.url);

// Resolve jsdom either from local/global NODE_PATH or fallback env var JSDOM_PATH
const jsdomPath = process.env.JSDOM_PATH || 'jsdom';
const { JSDOM } = require(jsdomPath);

const SOURCE_FILES = [
  'src/shared/text-utils.js',
  'src/shared/schema.js',
  'src/extractors/jsonld.js',
  'src/extractors/meta.js',
  'src/extractors/adapters.js',
  'src/extractors/heuristic.js',
  'src/extractors/index.js'
];

function runExtractorOnHtml(html, url) {
  const dom = new JSDOM(html, { url });
  const sandbox = {
    globalThis: null,
    window: dom.window,
    document: dom.window.document,
    URL,
    console
  };
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);

  for (const relPath of SOURCE_FILES) {
    const code = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
    vm.runInContext(code, ctx, { filename: relPath });
  }

  const snapjob = sandbox.__SNAPJOB__;
  const result = snapjob.extractors.extractJobFromDocument(dom.window.document, url);
  const formattedLabels = snapjob.schema.buildJobObject(result.job, { keyStyle: 'labels', includeRoleId: true });
  const formattedCamel = snapjob.schema.buildJobObject(result.job, { keyStyle: 'camelCase', includeRoleId: true });
  return { result, formattedLabels, formattedCamel, snapjob };
}

function loadFixture(name) {
  return fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
}

test('Layer 2: JSON-LD @graph JobPosting (Google Tel Aviv)', () => {
  const html = loadFixture('jsonld-google.html');
  const url = 'https://www.google.com/about/careers/applications/jobs/results/123456789-frontend-engineer?utm_source=linkedin&fbclid=999';
  const { formattedLabels, result } = runExtractorOnHtml(html, url);

  assert.equal(formattedLabels['Company'], 'Google');
  assert.equal(formattedLabels['Role ID / Title'], 'Frontend Engineer (GOOG-45210)');
  assert.equal(formattedLabels['Location'], 'Tel Aviv, Israel');
  assert.equal(
    formattedLabels['Job Link'],
    'https://www.google.com/about/careers/applications/jobs/results/123456789-frontend-engineer'
  );
  assert.match(formattedLabels['Description'], /Architect scalable TypeScript & React interfaces/);
  assert.match(formattedLabels['Description'], /- Collaborat/);
  assert.equal(result.meta.jsonLdStale, false);
});

test('Layer 1 + SPA Staleness Guard: LinkedIn split-pane ignores stale JSON-LD & canonicalizes URL', () => {
  const html = loadFixture('linkedin-splitpane.html');
  const url = 'https://www.linkedin.com/jobs/search/?currentJobId=4098765432&trk=public_jobs_topcard&utm_source=feed';
  const { formattedLabels, result } = runExtractorOnHtml(html, url);

  assert.equal(result.meta.jsonLdStale, true);
  assert.equal(formattedLabels['Company'], 'monday.com');
  assert.equal(formattedLabels['Role ID / Title'], 'Senior Frontend Engineer');
  assert.equal(formattedLabels['Location'], 'Tel Aviv, Israel (Hybrid)');
  assert.equal(formattedLabels['Job Link'], 'https://www.linkedin.com/jobs/view/4098765432/');
  assert.match(formattedLabels['Description'], /Work OS experiences/);
  assert.doesNotMatch(formattedLabels['Description'], /Stale description/);
});

test('Layer 1: LinkedIn new SDUI DOM (hashed classes, no h1, AI widget, dual lazy-columns)', () => {
  const html = loadFixture('linkedin-sdui-2026.html');
  const url = 'https://www.linkedin.com/jobs/view/4452212223/';
  const { formattedCamel } = runExtractorOnHtml(html, url);

  assert.equal(formattedCamel.company, 'iGATES - INFORMATION GATES Ltd');
  assert.equal(formattedCamel.roleTitle, 'Junior Technical Operations Engineer');
  assert.equal(formattedCamel.location, 'Tel Aviv-Yafo, Tel Aviv District, Israel (On-site)');
  assert.equal(formattedCamel.jobLink, 'https://www.linkedin.com/jobs/view/4452212223/');
  assert.match(formattedCamel.description, /This is a Junior \/ Entry-Level position/);
  assert.match(formattedCamel.description, /- Provide technical support for company products\.\n- Automate QA workflows/);
  assert.doesNotMatch(formattedCamel.description, /Use AI to assess/);
  assert.doesNotMatch(formattedCamel.description, /About the company/);
  assert.doesNotMatch(formattedCamel.description, /More jobs/);
  assert.doesNotMatch(formattedCamel.description, /Unrelated Left Pane Job/);
});

test('Layer 1: Workday dynamic SPA with requisition ID', () => {
  const html = loadFixture('workday-nvidia.html');
  const url = 'https://nvidia.wd5.myworkdayjobs.com/en-US/NVIDIAExternalCareerSite/job/Israel-Tel-Aviv/Senior-Frontend-Engineer_JR1987654?utm_medium=social';
  const { formattedLabels } = runExtractorOnHtml(html, url);

  assert.equal(formattedLabels['Company'], 'NVIDIA');
  assert.equal(formattedLabels['Role ID / Title'], 'Senior Frontend Engineer (JR1987654)');
  assert.equal(formattedLabels['Location'], 'Israel, Tel Aviv');
  assert.equal(
    formattedLabels['Job Link'],
    'https://nvidia.wd5.myworkdayjobs.com/en-US/NVIDIAExternalCareerSite/job/Israel-Tel-Aviv/Senior-Frontend-Engineer_JR1987654'
  );
  assert.match(formattedLabels['Description'], /telemetry dashboards in React and WebGL/);
});

test('Layer 1: Greenhouse board strips tracking params & cleans company prefix', () => {
  const html = loadFixture('greenhouse-wix.html');
  const url = 'https://boards.greenhouse.io/wix/jobs/5981234?gh_src=abc123&utm_campaign=spring';
  const { formattedLabels } = runExtractorOnHtml(html, url);

  assert.equal(formattedLabels['Company'], 'Wix');
  assert.equal(formattedLabels['Role ID / Title'], 'Staff Frontend Engineer');
  assert.equal(formattedLabels['Location'], 'Tel Aviv, Israel');
  assert.equal(formattedLabels['Job Link'], 'https://boards.greenhouse.io/wix/jobs/5981234');
  assert.match(formattedLabels['Description'], /browser internals, TypeScript/);
});

test('Layer 1: Comeet (Israel/Tel Aviv ATS)', () => {
  const html = loadFixture('comeet-appsflyer.html');
  const url = 'https://www.comeet.com/jobs/appsflyer/93.005/frontend-engineer/AB.123';
  const { formattedLabels } = runExtractorOnHtml(html, url);

  assert.equal(formattedLabels['Company'], 'AppsFlyer');
  assert.equal(formattedLabels['Role ID / Title'], 'Frontend Engineer');
  assert.equal(formattedLabels['Location'], 'Herzliya, Israel');
  assert.match(formattedLabels['Description'], /billions of mobile events/);
});

test('Layer 1: Comeet modern Spark Hire layout excludes All Jobs links, apply form, and @ Company title suffix', () => {
  const html = loadFixture('comeet-cellebrite.html');
  const url = 'https://www.comeet.com/jobs/Cellebrite/C3.00F/associate-software-engineer/50.F69';
  const { formattedCamel } = runExtractorOnHtml(html, url);

  assert.equal(formattedCamel.company, 'Cellebrite');
  assert.equal(formattedCamel.roleTitle, 'Associate Software Engineer');
  assert.equal(formattedCamel.location, 'Tel Aviv-Yafo, Tel Aviv District, IL');
  assert.equal(formattedCamel.jobLink, url);
  assert.match(formattedCamel.description, /^Company Overview\n\nCellebrite’s mission/);
  assert.match(formattedCamel.description, /Requirements\n\n- Bachelor’s degree/);
  assert.doesNotMatch(formattedCamel.description, /All Jobs/i);
  assert.doesNotMatch(formattedCamel.description, /Apply for this job/i);
  assert.doesNotMatch(formattedCamel.description, /Share this job/i);

  // Also verify trailing "@ Cellebrite" is stripped even when visible (no ng-hide)
  const visibleAtHtml = html.replace('class="ng-hide"', '');
  const { formattedCamel: visibleAtResult } = runExtractorOnHtml(visibleAtHtml, url);
  assert.equal(visibleAtResult.roleTitle, 'Associate Software Engineer');
});

test('Layer 1: Lever merges location + workplace type and excludes apply button section', () => {
  const html = loadFixture('lever-figma.html');
  const url = 'https://jobs.lever.co/figma/a1b2c3d4?lever-source=LinkedIn';
  const { formattedLabels } = runExtractorOnHtml(html, url);

  assert.equal(formattedLabels['Company'], 'Figma');
  assert.equal(formattedLabels['Role ID / Title'], 'Design Systems Engineer');
  assert.equal(formattedLabels['Location'], 'San Francisco, CA (Hybrid)');
  assert.equal(formattedLabels['Job Link'], 'https://jobs.lever.co/figma/a1b2c3d4');
  assert.match(formattedLabels['Description'], /foundational UI primitives/);
  assert.doesNotMatch(formattedLabels['Description'], /Apply for this job/);
});

test('Layer 4: Generic custom career page without JSON-LD prunes forms, cookies, and similar jobs', () => {
  const html = loadFixture('generic-custom.html');
  const url = 'https://careers.acmecorp.io/openings/platform-ui-engineer?utm_source=twitter';
  const { formattedLabels } = runExtractorOnHtml(html, url);

  assert.equal(formattedLabels['Company'], 'AcmeCorp');
  assert.equal(formattedLabels['Role ID / Title'], 'Platform UI Engineer (R-88412)');
  assert.equal(formattedLabels['Location'], 'Tel Aviv (Hybrid)');
  assert.equal(formattedLabels['Job Link'], 'https://careers.acmecorp.io/openings/platform-ui-engineer');
  assert.match(formattedLabels['Description'], /design systems and developer tooling/);
  assert.doesNotMatch(formattedLabels['Description'], /Submit Application/);
  assert.doesNotMatch(formattedLabels['Description'], /We use cookies/);
  assert.doesNotMatch(formattedLabels['Description'], /Similar Jobs/);
});

test('Layer 1 + SR-Only Filter: Eightfold.ai (Microsoft) skips sr-only Single Position & blank og:title', () => {
  const html = loadFixture('eightfold-microsoft.html');
  const url = 'https://apply.careers.microsoft.com/careers/job/1970393556957962?domain=microsoft.com';
  const { formattedCamel } = runExtractorOnHtml(html, url);

  assert.equal(formattedCamel.company, 'Microsoft');
  assert.equal(formattedCamel.roleTitle, 'Software Engineer Intern - MSC IL AI Innovation');
  assert.equal(formattedCamel.location, 'Israel, Multiple Locations');
  assert.equal(
    formattedCamel.jobLink,
    'https://apply.careers.microsoft.com/careers/job/1970393556957962?domain=microsoft.com'
  );
  assert.match(formattedCamel.description, /Microsoft Specialized Clouds AI Innovation/);
});

test('Layer 4: Custom career portal strips Career Site suffix, share widgets, empty icon bullets, and department from location', () => {
  const html = loadFixture('wordpress-jfrog.html');
  const url = 'https://join.jfrog.com/job/8264438-developer-support-engineer/';
  const { formattedCamel } = runExtractorOnHtml(html, url);

  assert.equal(formattedCamel.company, 'JFrog');
  assert.equal(formattedCamel.roleTitle, 'Developer Support Engineer - Netanya');
  assert.equal(formattedCamel.location, 'Netanya/Tel Aviv, Israel');
  assert.equal(formattedCamel.jobLink, 'https://join.jfrog.com/job/8264438-developer-support-engineer/');
  assert.match(formattedCamel.description, /^At JFrog, we’re reinventing DevSecOps/);
  assert.match(formattedCamel.description, /- Troubleshoot and investigate complex customer CI\/CD scenarios\n- Develop scripts/);
  assert.doesNotMatch(formattedCamel.description, /Share position/i);
  assert.doesNotMatch(formattedCamel.description, /^-\s*$/m);
  assert.doesNotMatch(formattedCamel.description, /Apply Here|Apply Now/);
});

test('Layer 4: Shopify/CMS career page excludes embedded form builder, privacy section, and fixes multiline li bullets', () => {
  const html = loadFixture('shopify-agilite.html');
  const url = 'https://agilite.co.il/pages/full-stack-developer-junior-mid';
  const { formattedCamel } = runExtractorOnHtml(html, url);

  assert.equal(formattedCamel.company, 'Agilite Israel');
  assert.equal(formattedCamel.roleTitle, 'Full Stack Developer (Junior/Mid)');
  assert.equal(formattedCamel.location, 'Holon, Israel');
  assert.equal(formattedCamel.jobLink, 'https://agilite.co.il/pages/full-stack-developer-junior-mid');
  assert.match(formattedCamel.description, /^Agilite is the fastest-growing brand/);
  assert.match(
    formattedCamel.description,
    /- End-to-End Development: Plan, architect, and build new features and internal tools from scratch\.\n- Full Stack Engineering: Write clean, scalable code/
  );
  assert.doesNotMatch(formattedCamel.description, /^-\s*$/m);
  assert.doesNotMatch(formattedCamel.description, /Apply for this position/i);
  assert.doesNotMatch(formattedCamel.description, /Upload your CV/i);
  assert.doesNotMatch(formattedCamel.description, /Loading form/i);
  assert.doesNotMatch(formattedCamel.description, /Privacy Policy/i);
});

test('Layer 4: Hebrew RTL job page extracts map-marker location and excludes CV upload, apply box, and copyright', () => {
  const html = loadFixture('hebrew-adamtotal.html');
  const url = 'https://campaign.adamtotal.co.il/?d=yuGYomcoYCbmRUHdWrFkOg%3d%3d';
  const { formattedCamel } = runExtractorOnHtml(html, url);

  assert.equal(formattedCamel.company, 'Adamtotal');
  assert.equal(formattedCamel.roleTitle, 'מפתח/ת תוכנה Junior – רמה א׳ - משרה 4821');
  assert.equal(formattedCamel.location, 'ירושלים יו"ש');
  assert.equal(formattedCamel.jobLink, url);
  assert.match(formattedCamel.description, /תיאור התפקיד:/);
  assert.match(formattedCamel.description, /- פיתוח תוכנה בהתאם למפרטים ולאפיון המערכת\./);
  assert.doesNotMatch(formattedCamel.description, /הגשת מועמדות/);
  assert.doesNotMatch(formattedCamel.description, /העלאת קורות חיים/);
  assert.doesNotMatch(formattedCamel.description, /Copyright/i);
});

test('Resilience: Malformed JSON-LD and sparse page never throw and still produce valid JSON', () => {
  const html = `
    <!doctype html>
    <html>
      <head>
        <title>Backend Developer - StartupXYZ</title>
        <script type="application/ld+json">{ invalid json ::: </script>
      </head>
      <body><h1>Backend Developer</h1></body>
    </html>
  `;
  const url = 'https://careers.startupxyz.com/jobs/backend-dev';
  const { formattedLabels, formattedCamel, snapjob, result } = runExtractorOnHtml(html, url);

  assert.equal(formattedLabels['Company'], 'StartupXYZ');
  assert.equal(formattedLabels['Role ID / Title'], 'Backend Developer');
  assert.equal(formattedLabels['Job Link'], url);
  assert.equal(formattedCamel.company, 'StartupXYZ');
  assert.equal(formattedCamel.roleTitle, 'Backend Developer');

  const defaultJsonStr = snapjob.schema.formatJobJson(result.job);
  const defaultReparsed = JSON.parse(defaultJsonStr);
  assert.deepEqual(Object.keys(defaultReparsed), [
    'company',
    'roleTitle',
    'jobLink',
    'description',
    'location'
  ]);

  const labelsJsonStr = snapjob.schema.formatJobJson(result.job, { keyStyle: 'labels', prettyPrint: true });
  const labelsReparsed = JSON.parse(labelsJsonStr);
  assert.deepEqual(Object.keys(labelsReparsed), [
    'Company',
    'Role ID / Title',
    'Job Link',
    'Description',
    'Location'
  ]);
});

test('Schema: TSV (Excel/Sheets) formatting with/without headers & RFC-4180 multiline escaping', () => {
  const html = loadFixture('jsonld-google.html');
  const url = 'https://www.google.com/about/careers/applications/jobs/results/123456789-frontend-engineer';
  const { snapjob } = runExtractorOnHtml(html, url);

  const sampleJob = {
    company: 'Acme "Cloud"\tCorp',
    roleTitle: 'Frontend Engineer',
    roleId: 'ENG-42',
    jobLink: url,
    description: 'Line 1: Build "fast" UIs\n- Bullet A\n- Bullet B',
    location: 'Tel Aviv, Israel'
  };

  // 1. With column headers
  const tsvWithHeaders = snapjob.schema.formatJobOutput(sampleJob, {
    outputFormat: 'tsv',
    tsvIncludeHeaders: true
  });
  const lines = tsvWithHeaders.split('\n');
  assert.equal(lines[0], 'Company\tRole ID / Title\tJob Link\tDescription\tLocation');
  assert.match(tsvWithHeaders, /"Acme ""Cloud"" Corp"\tFrontend Engineer \(ENG-42\)\t/);
  // Multiline description must be wrapped in double quotes with internal quotes doubled so Excel keeps it in 1 cell
  assert.match(tsvWithHeaders, /"Line 1: Build ""fast"" UIs\n- Bullet A\n- Bullet B"\tTel Aviv, Israel$/);

  // 2. Without column headers (for pasting into an existing spreadsheet table)
  const tsvRowOnly = snapjob.schema.formatJobOutput(sampleJob, {
    outputFormat: 'tsv',
    tsvIncludeHeaders: false
  });
  assert.doesNotMatch(tsvRowOnly, /^Company\tRole ID \/ Title/);
  assert.match(tsvRowOnly, /^"Acme ""Cloud"" Corp"\tFrontend Engineer \(ENG-42\)\t/);

  // 3. Explicit tab escaping inside escapeTsvCell
  assert.equal(snapjob.schema.escapeTsvCell('a\tb'), '"a\tb"');
  assert.equal(snapjob.schema.escapeTsvCell('plain text'), 'plain text');
});

test('Schema: Custom shortcut normalization, validation, and display formatting', () => {
  const html = '<!doctype html><html><body></body></html>';
  const { snapjob } = runExtractorOnHtml(html, 'https://example.com');
  const { normalizeShortcut, formatShortcutParts, normalizeSettings, DEFAULT_SHORTCUT } = snapjob.schema;
  const plain = (v) => JSON.parse(JSON.stringify(v));

  // Default shortcut
  assert.deepEqual(plain(formatShortcutParts(DEFAULT_SHORTCUT)), ['Alt', 'Shift', 'C']);

  // Valid custom shortcut (Ctrl+Shift+J)
  const custom = normalizeShortcut({ ctrlKey: true, shiftKey: true, code: 'KeyJ' });
  assert.deepEqual(plain(custom), {
    altKey: false,
    shiftKey: true,
    ctrlKey: true,
    metaKey: false,
    code: 'KeyJ',
    label: 'J'
  });
  assert.deepEqual(plain(formatShortcutParts(custom)), ['Ctrl', 'Shift', 'J']);

  // Invalid shortcuts (no primary modifier, or modifier-only key) fall back safely to default Alt+Shift+C
  assert.deepEqual(plain(normalizeShortcut({ shiftKey: true, code: 'KeyC' })), plain(DEFAULT_SHORTCUT));
  assert.deepEqual(plain(normalizeShortcut({ altKey: true, code: 'ShiftLeft' })), plain(DEFAULT_SHORTCUT));
  assert.deepEqual(plain(normalizeShortcut(null)), plain(DEFAULT_SHORTCUT));

  // normalizeSettings preserves outputFormat, tsvIncludeHeaders, and shortcut
  const settings = normalizeSettings({
    outputFormat: 'tsv',
    tsvIncludeHeaders: false,
    shortcut: custom
  });
  assert.equal(settings.outputFormat, 'tsv');
  assert.equal(settings.tsvIncludeHeaders, false);
  assert.deepEqual(plain(settings.shortcut), plain(custom));
});
