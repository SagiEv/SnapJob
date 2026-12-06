#!/usr/bin/env node
/**
 * Zero-dependency Chrome Web Store API v2 uploader & publisher for SnapJob.
 *
 * Authentication (choose one):
 *   1. Recommended (Service Account):
 *      - CWS_SERVICE_ACCOUNT_JSON  (full JSON key contents)
 *   2. Alternative (OAuth2 Refresh Token):
 *      - CWS_CLIENT_ID
 *      - CWS_CLIENT_SECRET
 *      - CWS_REFRESH_TOKEN
 *
 * Required identifiers:
 *   - CWS_PUBLISHER_ID   (from Chrome Web Store Developer Dashboard -> Account)
 *   - CWS_EXTENSION_ID   (32-character item ID)
 *
 * Optional flags / env:
 *   --zip <path>         Path to packaged .zip (or CWS_ZIP_PATH)
 *   --publish-type       DEFAULT_PUBLISH (default) or STAGED_PUBLISH (or CWS_PUBLISH_TYPE)
 *   --upload-only        Upload draft without submitting for review (or CWS_UPLOAD_ONLY=true)
 *   --dry-run            Validate inputs and JWT creation without calling Google APIs
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const CWS_SCOPE = 'https://www.googleapis.com/auth/chromewebstore';
const CWS_UPLOAD_BASE = 'https://chromewebstore.googleapis.com/upload/v2';
const CWS_API_BASE = 'https://chromewebstore.googleapis.com/v2';

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function createServiceAccountJwt(serviceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const payload = {
    iss: serviceAccount.client_email,
    scope: CWS_SCOPE,
    aud: serviceAccount.token_uri || TOKEN_ENDPOINT,
    iat: now,
    exp: now + 3600
  };

  const signingInput = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(JSON.stringify(payload))}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(serviceAccount.private_key);
  return `${signingInput}.${base64UrlEncode(signature)}`;
}

async function fetchAccessToken(env) {
  if (env.CWS_SERVICE_ACCOUNT_JSON) {
    let sa;
    try {
      sa = JSON.parse(env.CWS_SERVICE_ACCOUNT_JSON);
    } catch (err) {
      throw new Error(`Invalid CWS_SERVICE_ACCOUNT_JSON: ${err.message}`);
    }
    if (!sa.client_email || !sa.private_key) {
      throw new Error('CWS_SERVICE_ACCOUNT_JSON must contain client_email and private_key.');
    }

    const assertion = createServiceAccountJwt(sa);
    const tokenUrl = sa.token_uri || TOKEN_ENDPOINT;
    const res = await fetch(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion
      })
    });
    const data = await res.json();
    if (!res.ok || !data.access_token) {
      throw new Error(`Service account token exchange failed (${res.status}): ${JSON.stringify(data)}`);
    }
    return data.access_token;
  }

  if (env.CWS_CLIENT_ID && env.CWS_CLIENT_SECRET && env.CWS_REFRESH_TOKEN) {
    const res = await fetch(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: env.CWS_CLIENT_ID,
        client_secret: env.CWS_CLIENT_SECRET,
        refresh_token: env.CWS_REFRESH_TOKEN,
        grant_type: 'refresh_token'
      })
    });
    const data = await res.json();
    if (!res.ok || !data.access_token) {
      throw new Error(`OAuth2 token refresh failed (${res.status}): ${JSON.stringify(data)}`);
    }
    return data.access_token;
  }

  throw new Error(
    'Missing Chrome Web Store credentials. Provide CWS_SERVICE_ACCOUNT_JSON (recommended) or CWS_CLIENT_ID + CWS_CLIENT_SECRET + CWS_REFRESH_TOKEN.'
  );
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function uploadPackage(token, publisherId, extensionId, zipBuffer) {
  const url = `${CWS_UPLOAD_BASE}/publishers/${encodeURIComponent(publisherId)}/items/${encodeURIComponent(extensionId)}:upload`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/zip'
    },
    body: zipBuffer
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch (_) {
    data = { raw: text };
  }
  if (!res.ok) {
    throw new Error(`CWS upload failed (${res.status}): ${JSON.stringify(data)}`);
  }
  return data;
}

async function fetchStatus(token, publisherId, extensionId) {
  const url = `${CWS_API_BASE}/publishers/${encodeURIComponent(publisherId)}/items/${encodeURIComponent(extensionId)}:fetchStatus`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` }
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(`CWS fetchStatus failed (${res.status}): ${JSON.stringify(data)}`);
  }
  return data;
}

async function publishItem(token, publisherId, extensionId, publishType) {
  const url = `${CWS_API_BASE}/publishers/${encodeURIComponent(publisherId)}/items/${encodeURIComponent(extensionId)}:publish`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ publishType })
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(`CWS publish failed (${res.status}): ${JSON.stringify(data)}`);
  }
  return data;
}

function parseArgs(argv) {
  const opts = {
    zipPath: process.env.CWS_ZIP_PATH || '',
    publishType: process.env.CWS_PUBLISH_TYPE || 'DEFAULT_PUBLISH',
    uploadOnly: String(process.env.CWS_UPLOAD_ONLY || '').toLowerCase() === 'true',
    dryRun: false
  };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--zip' && argv[i + 1]) opts.zipPath = argv[++i];
    else if (argv[i] === '--publish-type' && argv[i + 1]) opts.publishType = argv[++i];
    else if (argv[i] === '--upload-only') opts.uploadOnly = true;
    else if (argv[i] === '--dry-run') opts.dryRun = true;
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv);

  if (!opts.zipPath) {
    throw new Error('Missing --zip <path> (or CWS_ZIP_PATH).');
  }
  const resolvedZip = path.resolve(opts.zipPath);
  if (!fs.existsSync(resolvedZip)) {
    throw new Error(`ZIP file not found: ${resolvedZip}`);
  }
  if (!['DEFAULT_PUBLISH', 'STAGED_PUBLISH'].includes(opts.publishType)) {
    throw new Error(`Invalid publish type "${opts.publishType}". Use DEFAULT_PUBLISH or STAGED_PUBLISH.`);
  }

  const zipBuffer = fs.readFileSync(resolvedZip);
  const publisherId = (process.env.CWS_PUBLISHER_ID || '').trim();
  const extensionId = (process.env.CWS_EXTENSION_ID || '').trim();

  if (opts.dryRun) {
    console.log(`[dry-run] ZIP ready: ${resolvedZip} (${(zipBuffer.length / 1024).toFixed(1)} KB)`);
    console.log(`[dry-run] Mode: ${opts.uploadOnly ? 'upload-only' : opts.publishType}`);
    if (process.env.CWS_SERVICE_ACCOUNT_JSON) {
      const sa = JSON.parse(process.env.CWS_SERVICE_ACCOUNT_JSON);
      const jwt = createServiceAccountJwt(sa);
      console.log(`[dry-run] Signed RS256 JWT successfully (${jwt.split('.').length} segments).`);
    }
    return;
  }

  if (!publisherId || !extensionId) {
    throw new Error('Missing required environment variables: CWS_PUBLISHER_ID and CWS_EXTENSION_ID.');
  }

  console.log(`Authenticating with Google OAuth2 (scope: ${CWS_SCOPE})...`);
  const token = await fetchAccessToken(process.env);

  console.log(`Uploading ${path.basename(resolvedZip)} (${(zipBuffer.length / 1024).toFixed(1)} KB) to CWS API v2...`);
  const uploadResult = await uploadPackage(token, publisherId, extensionId, zipBuffer);
  console.log('Upload response:', JSON.stringify(uploadResult));

  let uploadState = uploadResult.uploadState || 'SUCCEEDED';
  if (uploadState === 'IN_PROGRESS') {
    for (let attempt = 1; attempt <= 12; attempt++) {
      console.log(`Upload still processing; polling fetchStatus (${attempt}/12)...`);
      await sleep(5000);
      const status = await fetchStatus(token, publisherId, extensionId);
      uploadState = status.lastAsyncUploadState || status.uploadState || 'SUCCEEDED';
      console.log(`Current upload state: ${uploadState}`);
      if (uploadState !== 'IN_PROGRESS') break;
    }
  }

  if (uploadState === 'FAILED' || uploadState === 'NOT_FOUND') {
    throw new Error(`Upload did not succeed (state: ${uploadState}).`);
  }

  if (opts.uploadOnly) {
    console.log('Upload-only mode enabled. Skipping :publish step.');
    return;
  }

  console.log(`Submitting revision to Chrome Web Store (${opts.publishType})...`);
  const publishResult = await publishItem(token, publisherId, extensionId, opts.publishType);
  console.log('Publish response:', JSON.stringify(publishResult));
  console.log('Deployment complete!');
}

main().catch((err) => {
  console.error(`ERROR: ${err.message}`);
  process.exit(1);
});
