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
  'sam',
  'ntds.dit',
]);

// Windows reserved device names that can cause hangs or unexpected device I/O if written.
const WINDOWS_RESERVED_DEVICE_RE = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i;

function stripWindowsLongPrefix(p: string): string {
  if (p.startsWith('\\\\?\\UNC\\')) {
    return `\\\\${p.slice(8)}`;
  }
  if (p.startsWith('\\\\?\\')) {
    return p.slice(4);
  }
  return p;
}

function getProtectedDirectories(): string[] {
  const home = os.homedir();
  const haskaHome = process.env.HASKA_HOME || path.join(home, '.haska-agent');
  const list = [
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
  ];

  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    const winDir = process.env.SystemRoot || 'C:\\Windows';
    list.push(
      path.join(appData, 'Microsoft', 'Credentials'),
      path.join(appData, 'Microsoft', 'Protect'),
      path.join(localAppData, 'Microsoft', 'Credentials'),
      path.join(localAppData, 'Microsoft', 'Vault'),
      path.join(winDir, 'System32', 'config'),
      path.join(winDir, 'System32', 'drivers', 'etc', 'hosts'),
    );
  }

  return list.map((p) => stripWindowsLongPrefix(path.resolve(p)));
}

function realpathSafe(p: string): string {
  const fn = typeof fs.realpathSync.native === 'function' ? fs.realpathSync.native : fs.realpathSync;
  return stripWindowsLongPrefix(fn(p));
}

function resolveWithExistingRealpath(targetPath: string): string {
  const absolute = stripWindowsLongPrefix(path.resolve(targetPath));
  if (fs.existsSync(absolute)) {
    try {
      return realpathSafe(absolute);
    } catch {
      return absolute;
    }
  }

  // Walk upwards until an existing ancestor is found (defeats symlinks and NTFS junctions),
  // then re-join trailing segments.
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
    baseReal = realpathSafe(cursor);
  } catch {
    baseReal = cursor;
  }
  return stripWindowsLongPrefix(path.join(baseReal, ...trailing));
}

function isInsideDirectory(candidatePath: string, rootDir: string): boolean {
  const normCand = stripWindowsLongPrefix(candidatePath);
  const normRoot = stripWindowsLongPrefix(rootDir);
  const rootWithSep = normRoot.endsWith(path.sep) ? normRoot : `${normRoot}${path.sep}`;
  if (process.platform === 'win32') {
    const lowerCand = normCand.toLowerCase();
    const lowerRoot = normRoot.toLowerCase();
    const lowerNormRoot = rootWithSep.toLowerCase();
    return lowerCand === lowerRoot || lowerCand.startsWith(lowerNormRoot);
  }
  return normCand === normRoot || normCand.startsWith(rootWithSep);
}

/**
 * Converts a resolved Windows path exceeding 240 chars into an extended-length
 * `\\?\` path when performing native fs operations on Windows.
 */
export function toFsSafePath(resolvedPath: string): string {
  if (process.platform !== 'win32') return resolvedPath;
  if (resolvedPath.startsWith('\\\\?\\') || resolvedPath.length < 240) {
    return resolvedPath;
  }
  if (resolvedPath.startsWith('\\\\')) {
    return `\\\\?\\UNC\\${resolvedPath.slice(2)}`;
  }
  return `\\\\?\\${resolvedPath}`;
}

export function hasWindowsReservedSegment(candidatePath: string): boolean {
  const segments = candidatePath.split(/[\\/]+/).filter(Boolean);
  return segments.some((seg) => WINDOWS_RESERVED_DEVICE_RE.test(seg));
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

  if (hasWindowsReservedSegment(requestedPath)) {
    return {
      allowed: false,
      resolvedPath: '',
      isWithinWorkspace: false,
      isSensitive: false,
      reason: `Path contains a Windows reserved device filename: ${requestedPath}`,
    };
  }

  const cleanedReq = stripWindowsLongPrefix(requestedPath);
  const realWorkspace = resolveWithExistingRealpath(workspaceRoot);
  const candidateRaw = path.isAbsolute(cleanedReq)
    ? cleanedReq
    : path.resolve(realWorkspace, cleanedReq);
  const resolvedPath = resolveWithExistingRealpath(candidateRaw);
  const isWithinWorkspace = isInsideDirectory(resolvedPath, realWorkspace);

  const baseName = path.basename(resolvedPath).toLowerCase();
  const protectedDirs = getProtectedDirectories();
  const hitsProtectedDir = protectedDirs.some((dir) => isInsideDirectory(resolvedPath, dir));
  const isDpapiCred = /^cred_[a-z0-9_-]+\.dpapi$/i.test(baseName);
  const isSensitive = hitsProtectedDir || SENSITIVE_BASENAMES.has(baseName) || isDpapiCred;

  // Never allow modifying or reading HASKA's own credential vault, OS credential stores, or sibling agents.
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
