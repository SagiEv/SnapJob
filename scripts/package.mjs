#!/usr/bin/env node
/**
 * Zero-dependency Chrome Extension packager for SnapJob.
 *
 * - Validates manifest.json & verifies all referenced files exist
 * - Optionally validates that a Git release tag matches manifest.version (--check-tag v1.0.0)
 * - Writes a clean, POSIX-path ZIP archive (manifest.json + icons/ + src/) to dist/snapjob-v<version>.zip
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

// Allowlist of runtime paths bundled into the Chrome Web Store ZIP
const INCLUDE_PATHS = ['manifest.json', 'icons', 'src'];

// --- Minimal standard CRC32 + PKZIP writer (always writes POSIX "/" paths) ---

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(date) {
  const d = date instanceof Date ? date : new Date();
  const dosTime =
    ((d.getHours() & 0x1f) << 11) |
    ((d.getMinutes() & 0x3f) << 5) |
    ((Math.floor(d.getSeconds() / 2)) & 0x1f);
  const dosDate =
    ((Math.max(0, d.getFullYear() - 1980) & 0x7f) << 9) |
    (((d.getMonth() + 1) & 0x0f) << 5) |
    (d.getDate() & 0x1f);
  return { dosTime, dosDate };
}

function buildZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const uncompressed = entry.data;
    const compressed = zlib.deflateRawSync(uncompressed, { level: 9 });
    const useDeflate = compressed.length < uncompressed.length;
    const payload = useDeflate ? compressed : uncompressed;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(uncompressed);
    const { dosTime, dosDate } = toDosTimeDate(entry.mtime);

    // Local file header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, payload);

    // Central directory header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

// --- Manifest validation & file collection ---

function collectFiles(relPath, out = []) {
  const abs = path.join(ROOT, relPath);
  if (!fs.existsSync(abs)) {
    throw new Error(`Required path missing: ${relPath}`);
  }
  const stat = fs.statSync(abs);
  if (stat.isDirectory()) {
    const names = fs.readdirSync(abs).sort();
    for (const name of names) {
      if (name.startsWith('.') || name === 'Thumbs.db' || name.endsWith('.ico')) continue;
      collectFiles(path.join(relPath, name), out);
    }
  } else if (stat.isFile()) {
    const posixName = relPath.split(path.sep).join('/');
    out.push({
      name: posixName,
      data: fs.readFileSync(abs),
      mtime: stat.mtime
    });
  }
  return out;
}

function validateManifest(manifest) {
  if (manifest.manifest_version !== 3) {
    throw new Error(`Expected manifest_version 3, got ${manifest.manifest_version}`);
  }
  if (!manifest.name || typeof manifest.name !== 'string') {
    throw new Error('manifest.json is missing a valid "name"');
  }
  if (!manifest.version || !/^\d+(\.\d+){0,3}$/.test(manifest.version)) {
    throw new Error(`Invalid Chrome extension version "${manifest.version}" (must be 1–4 dot-separated integers)`);
  }

  // Verify every file referenced by manifest.json exists
  const referenced = [];
  if (manifest.background?.service_worker) referenced.push(manifest.background.service_worker);
  if (manifest.action?.default_popup) referenced.push(manifest.action.default_popup);
  for (const iconPath of Object.values(manifest.icons || {})) referenced.push(iconPath);
  for (const iconPath of Object.values(manifest.action?.default_icon || {})) referenced.push(iconPath);
  for (const cs of manifest.content_scripts || []) {
    for (const f of [...(cs.js || []), ...(cs.css || [])]) referenced.push(f);
  }

  for (const rel of new Set(referenced)) {
    const full = path.join(ROOT, rel);
    if (!fs.existsSync(full)) {
      throw new Error(`File referenced in manifest.json does not exist: ${rel}`);
    }
  }
}

function parseArgs(argv) {
  const opts = { checkTag: process.env.RELEASE_TAG || '', outPath: '' };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--check-tag' && argv[i + 1]) {
      opts.checkTag = argv[++i];
    } else if (argv[i] === '--out' && argv[i + 1]) {
      opts.outPath = argv[++i];
    }
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv);
  const manifestPath = path.join(ROOT, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  validateManifest(manifest);

  if (opts.checkTag) {
    const normalizedTag = opts.checkTag.replace(/^refs\/tags\//, '').replace(/^v/, '');
    if (normalizedTag !== manifest.version) {
      throw new Error(
        `Release tag "${opts.checkTag}" (normalized: "${normalizedTag}") does not match manifest.json version "${manifest.version}".`
      );
    }
    console.log(`Tag check passed: ${opts.checkTag} === manifest.version (${manifest.version})`);
  }

  const entries = [];
  for (const rel of INCLUDE_PATHS) {
    collectFiles(rel, entries);
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));

  const outDir = path.join(ROOT, 'dist');
  const zipPath = opts.outPath
    ? path.resolve(ROOT, opts.outPath)
    : path.join(outDir, `snapjob-v${manifest.version}.zip`);

  fs.mkdirSync(path.dirname(zipPath), { recursive: true });
  const zipBuf = buildZipBuffer(entries);
  fs.writeFileSync(zipPath, zipBuf);

  console.log(`Packaged ${entries.length} files -> ${path.relative(ROOT, zipPath)} (${(zipBuf.length / 1024).toFixed(1)} KB)`);
  for (const e of entries) {
    console.log(`  - ${e.name}`);
  }

  // Emit GitHub Actions outputs when running inside GHA
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      `version=${manifest.version}\nzip_path=${zipPath}\nzip_name=${path.basename(zipPath)}\n`
    );
  }
}

main();
