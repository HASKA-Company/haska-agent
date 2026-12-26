#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const ALLOWED_TOKENS = [
  'MIT',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'ISC',
  '0BSD',
  'CC0-1.0',
  'CC-BY-4.0',
  'Unlicense',
  'BlueOak-1.0.0',
  'Python-2.0',
  'Zlib',
  'WTFPL',
  'MPL-2.0',
];

const FORBIDDEN_PATTERNS = [/\bAGPL\b/i, /\bGPL-/i, /\bLGPL\b/i, /\bSSPL\b/i, /\bBUSL\b/i, /PROPRIETARY/i];

function isLicensePermissive(raw) {
  if (!raw) return false;
  const text = typeof raw === 'string' ? raw : raw.type || JSON.stringify(raw);
  // Dual-licensed expressions like "(MIT OR GPL-2.0)" are allowed if an allowed permissive license is present with OR.
  if (/\bOR\b/i.test(text)) {
    return ALLOWED_TOKENS.some((tok) => text.includes(tok));
  }
  if (FORBIDDEN_PATTERNS.some((re) => re.test(text))) {
    return false;
  }
  return ALLOWED_TOKENS.some((tok) => text.includes(tok));
}

const rootDir = process.cwd();
const pnpmDir = path.join(rootDir, 'node_modules', '.pnpm');
const violations = [];
const counts = new Map();
let totalChecked = 0;

function checkPackageJson(pkgPath) {
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    if (!pkg.name) return;
    totalChecked++;
    const lic = pkg.license || (Array.isArray(pkg.licenses) ? pkg.licenses.map((l) => l.type).join(' OR ') : 'UNKNOWN');
    const licStr = typeof lic === 'string' ? lic : JSON.stringify(lic);
    counts.set(licStr, (counts.get(licStr) || 0) + 1);
    if (!isLicensePermissive(lic)) {
      violations.push({ name: pkg.name, version: pkg.version, license: licStr, path: pkgPath });
    }
  } catch {
    // Ignore unreadable manifests.
  }
}

if (fs.existsSync(pnpmDir)) {
  for (const entry of fs.readdirSync(pnpmDir)) {
    const nm = path.join(pnpmDir, entry, 'node_modules');
    if (!fs.existsSync(nm)) continue;
    for (const mod of fs.readdirSync(nm)) {
      if (mod.startsWith('.')) continue;
      const full = path.join(nm, mod);
      if (mod.startsWith('@')) {
        if (!fs.statSync(full).isDirectory()) continue;
        for (const sub of fs.readdirSync(full)) {
          const pkgJson = path.join(full, sub, 'package.json');
          if (fs.existsSync(pkgJson)) checkPackageJson(pkgJson);
        }
      } else {
        const pkgJson = path.join(full, 'package.json');
        if (fs.existsSync(pkgJson)) checkPackageJson(pkgJson);
      }
    }
  }
}

// Verify core/server/cli have ZERO third-party runtime dependencies!
for (const pkgRel of ['packages/core/package.json', 'packages/server/package.json', 'packages/cli/package.json']) {
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, pkgRel), 'utf8'));
  const externalDeps = Object.keys(pkg.dependencies || {}).filter((d) => !d.startsWith('@haska-agent/'));
  if (externalDeps.length > 0) {
    violations.push({
      name: pkg.name,
      version: pkg.version,
      license: `UNEXPECTED_CORE_RUNTIME_DEPS: ${externalDeps.join(', ')}`,
      path: pkgRel,
    });
  }
}

console.log(`License audit checked ${totalChecked} installed packages.`);
for (const [lic, count] of [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)) {
  console.log(`  ${String(count).padStart(4)}  ${lic}`);
}

if (violations.length > 0) {
  console.error('\nLicense / supply-chain policy violations found:');
  for (const v of violations) {
    console.error(`  - ${v.name}@${v.version}: ${v.license} (${v.path})`);
  }
  process.exit(1);
}

console.log('PASS: All dependencies comply with Apache-2.0 compatible permissive licensing and zero-dep core policy.');
