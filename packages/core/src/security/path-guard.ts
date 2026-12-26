import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { PermissionMode } from '../types/index.js';

export interface PathValidationResult {
  allowed: boolean;
  resolvedPath: string;
  isWithinWorkspace: boolean;
  isSensitive: boolean;
  reason?: string;
}

const SENSITIVE_BASENAMES = new Set([
  '.vault-key',
  'vault.enc.json',
  'id_rsa',
  'id_ed25519',
  'id_ecdsa',
  'shadow',
  'sudoers',
  '.npmrc',
  '.netrc',
]);

function getProtectedDirectories(): string[] {
  const home = os.homedir();
  const haskaHome = process.env.HASKA_HOME || path.join(home, '.haska-agent');
  return [
    path.join(home, '.ssh'),
    path.join(home, '.gnupg'),
    path.join(home, '.aws'),
    path.join(home, '.claude'),
    path.join(home, '.codex'),
    path.join(home, '.openclaw'),
    path.join(home, '.gemini'),
    path.join(home, '.antigravity'),
    path.join(haskaHome, '.vault-key'),
    path.join(haskaHome, 'vault.enc.json'),
    '/etc/shadow',
    '/etc/sudoers',
    '/etc/sudoers.d',
  ].map((p) => path.resolve(p));
}

function resolveWithExistingRealpath(targetPath: string): string {
  const absolute = path.resolve(targetPath);
  if (fs.existsSync(absolute)) {
    try {
      return fs.realpathSync(absolute);
    } catch {
      return absolute;
    }
  }

  // Walk upwards until an existing ancestor is found, then re-join trailing segments.
  const trailing: string[] = [];
  let cursor = absolute;
  while (!fs.existsSync(cursor)) {
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    trailing.unshift(path.basename(cursor));
    cursor = parent;
  }

  let baseReal = cursor;
  try {
    baseReal = fs.realpathSync(cursor);
  } catch {
    baseReal = cursor;
  }
  return path.join(baseReal, ...trailing);
}

function isInsideDirectory(candidatePath: string, rootDir: string): boolean {
  const normalizedRoot = rootDir.endsWith(path.sep) ? rootDir : `${rootDir}${path.sep}`;
  if (process.platform === 'win32') {
    const lowerCand = candidatePath.toLowerCase();
    const lowerRoot = rootDir.toLowerCase();
    const lowerNormRoot = normalizedRoot.toLowerCase();
    return lowerCand === lowerRoot || lowerCand.startsWith(lowerNormRoot);
  }
  return candidatePath === rootDir || candidatePath.startsWith(normalizedRoot);
}

export function validatePathAccess(
  requestedPath: string,
  workspaceRoot: string,
  mode: PermissionMode,
  accessType: 'read' | 'write' | 'delete',
): PathValidationResult {
  if (!requestedPath || typeof requestedPath !== 'string') {
    return {
      allowed: false,
      resolvedPath: '',
      isWithinWorkspace: false,
      isSensitive: false,
      reason: 'Path is empty or invalid.',
    };
  }

  if (requestedPath.includes('\0')) {
    return {
      allowed: false,
      resolvedPath: '',
      isWithinWorkspace: false,
      isSensitive: true,
      reason: 'Path contains null byte.',
    };
  }

  const realWorkspace = resolveWithExistingRealpath(workspaceRoot);
  const candidateRaw = path.isAbsolute(requestedPath)
    ? requestedPath
    : path.resolve(realWorkspace, requestedPath);
  const resolvedPath = resolveWithExistingRealpath(candidateRaw);
  const isWithinWorkspace = isInsideDirectory(resolvedPath, realWorkspace);

  const baseName = path.basename(resolvedPath);
  const protectedDirs = getProtectedDirectories();
  const hitsProtectedDir = protectedDirs.some((dir) => isInsideDirectory(resolvedPath, dir));
  const isSensitive = hitsProtectedDir || SENSITIVE_BASENAMES.has(baseName);

  // Never allow modifying or reading HASKA's own credential vault or other agents' configs silently.
  if (isSensitive) {
    return {
      allowed: false,
      resolvedPath,
      isWithinWorkspace,
      isSensitive: true,
      reason: `Access to sensitive credential or protected tool path is blocked: ${resolvedPath}`,
    };
  }

  if ((accessType === 'write' || accessType === 'delete') && (mode === 'read_only' || mode === 'plan')) {
    return {
      allowed: false,
      resolvedPath,
      isWithinWorkspace,
      isSensitive: false,
      reason: `Mode "${mode}" prohibits ${accessType} operations.`,
    };
  }

  if (!isWithinWorkspace && mode !== 'full_access') {
    return {
      allowed: false,
      resolvedPath,
      isWithinWorkspace: false,
      isSensitive: false,
      reason: `Path escapes active workspace (${realWorkspace}). Switch to Full Access explicitly to operate outside workspace.`,
    };
  }

  return {
    allowed: true,
    resolvedPath,
    isWithinWorkspace,
    isSensitive: false,
  };
}
