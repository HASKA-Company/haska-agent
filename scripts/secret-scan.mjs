#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PATTERNS = [
  { name: 'Anthropic API Key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g },
  { name: 'OpenAI Live Key', re: /\bsk-(?:proj|svcacct|admin)-[A-Za-z0-9_-]{20,}\b/g },
  { name: 'Generic Live sk- Key', re: /\bsk-[A-Za-z0-9]{24,}\b/g },
  { name: 'GitHub Token', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{24,}\b/g },
  { name: 'GitHub Fine-Grained PAT', re: /\bgithub_pat_[A-Za-z0-9_]{24,}\b/g },
  { name: 'AWS Access Key', re: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: 'Private Key Header', re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g },
];

const ALLOWLIST_PATHS = [
  /^tests\//,
  /^scripts\/secret-scan\.mjs$/,
  /^packages\/core\/src\/security\/redaction\.ts$/,
];

const IGNORE_VALUES = [/sk-test/i, /sk-mock/i, /sk-example/i, /sk-your/i, /example/i, /REDACTED/];

let files = [];
try {
  const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    encoding: 'utf8',
  });
  files = out.split('\n').filter(Boolean);
} catch {
  console.error('Failed to enumerate workspace files via git ls-files.');
  process.exit(1);
}

const findings = [];

for (const relPath of files) {
  if (ALLOWLIST_PATHS.some((re) => re.test(relPath))) continue;
  const full = path.resolve(relPath);
  if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) continue;
  if (fs.statSync(full).size > 2 * 1024 * 1024) continue;

  const buf = fs.readFileSync(full);
  if (buf.includes(0)) continue; // Skip binary files.
  const text = buf.toString('utf8');

  for (const { name, re } of PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text)) !== null) {
      const value = m[0];
      if (IGNORE_VALUES.some((ig) => ig.test(value))) continue;
      const line = text.slice(0, m.index).split('\n').length;
      findings.push({ file: relPath, line, type: name, preview: `${value.slice(0, 6)}...` });
    }
  }
}

if (findings.length > 0) {
  console.error('FAIL: Potential secrets detected in repository:');
  for (const f of findings) {
    console.error(`  - ${f.file}:${f.line} [${f.type}] (${f.preview})`);
  }
  process.exit(1);
}

console.log(`PASS: Secret scan verified ${files.length} files with 0 leaked credentials.`);
