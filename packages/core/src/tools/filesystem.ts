import fs from 'node:fs';
import path from 'node:path';
import type { PermissionMode, ToolDefinition } from '../types/index.js';
import { toFsSafePath, validatePathAccess } from '../security/path-guard.js';

export interface ToolExecutionContext {
  workspaceRoot: string;
  haskaHome: string;
  sessionId: string;
  permissionMode: PermissionMode;
  signal: AbortSignal;
  onPlanUpdate?: (items: Array<{ id: string; title: string; status: 'pending' | 'in_progress' | 'done' | 'failed'; notes?: string }>) => void;
}

export interface RegisteredTool {
  definition: ToolDefinition;
  execute: (args: Record<string, unknown>, ctx: ToolExecutionContext) => Promise<string>;
}

const MAX_READ_BYTES = 128 * 1024;
const IGNORED_DIRS = new Set(['.git', 'node_modules', '.pnpm-store', 'dist', 'build', '.next', 'target']);

function resolveSafe(
  rawPath: string,
  ctx: ToolExecutionContext,
  access: 'read' | 'write' | 'delete',
): string {
  const check = validatePathAccess(rawPath, ctx.workspaceRoot, ctx.permissionMode, access);
  if (!check.allowed) {
    throw new Error(check.reason ?? 'Path access denied.');
  }
  return toFsSafePath(check.resolvedPath);
}

function globToRegex(pattern: string): RegExp {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*\//g, '(?:.*/)?')
    .replace(/\*\*/g, '.*')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '[^/]');
  return new RegExp(`^${escaped}$`);
}

function walkFiles(
  rootDir: string,
  currentDir: string,
  results: string[],
  maxResults: number,
  signal: AbortSignal,
): void {
  if (signal.aborted || results.length >= maxResults) return;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(currentDir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (signal.aborted || results.length >= maxResults) return;
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      walkFiles(rootDir, path.join(currentDir, entry.name), results, maxResults, signal);
    } else if (entry.isFile()) {
      const rel = path.relative(rootDir, path.join(currentDir, entry.name)).split(path.sep).join('/');
      results.push(rel);
    }
  }
}

export function createFilesystemTools(): RegisteredTool[] {
  return [
    {
      definition: {
        name: 'read_file',
        description:
          'Read UTF-8 text contents of a file with optional 1-indexed start_line and end_line bounds.',
        riskCategory: 'read',
        inputSchema: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'File path relative to workspace or absolute.' },
            start_line: { type: 'integer', description: '1-indexed starting line (optional).' },
            end_line: { type: 'integer', description: '1-indexed inclusive ending line (optional).' },
          },
          required: ['path'],
          additionalProperties: false,
        },
      },
      async execute(args, ctx) {
        const target = resolveSafe(String(args.path ?? ''), ctx, 'read');
        if (!fs.existsSync(target)) {
          throw new Error(`File not found: ${target}`);
        }
        const stat = fs.statSync(target);
        if (stat.isDirectory()) {
          throw new Error(`Path is a directory, use list_dir instead: ${target}`);
        }
        const raw = fs.readFileSync(target);
        const truncatedBytes = raw.length > MAX_READ_BYTES;
        const text = raw.subarray(0, MAX_READ_BYTES).toString('utf8');
        const lines = text.split('\n');
        const start = Math.max(1, Number(args.start_line ?? 1));
        const end = Math.min(lines.length, Number(args.end_line ?? lines.length));
        const slice = lines
          .slice(start - 1, end)
          .map((line, i) => `${start + i}: ${line}`)
          .join('\n');
        return truncatedBytes
          ? `${slice}\n\n[Truncated at ${MAX_READ_BYTES} bytes; use start_line/end_line to inspect ranges]`
          : slice;
      },
    },

    {
      definition: {
        name: 'write_file',
        description: 'Create a new file or overwrite an existing file with UTF-8 content. Creates parent directories automatically.',
        riskCategory: 'write',
        inputSchema: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Destination file path.' },
            content: { type: 'string', description: 'Full UTF-8 file content.' },
          },
          required: ['path', 'content'],
          additionalProperties: false,
        },
      },
      async execute(args, ctx) {
        const target = resolveSafe(String(args.path ?? ''), ctx, 'write');
        const content = String(args.content ?? '');
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, content, 'utf8');
        return `Wrote ${Buffer.byteLength(content, 'utf8')} bytes to ${path.relative(ctx.workspaceRoot, target) || target}`;
      },
    },

    {
      definition: {
        name: 'edit_file',
        description: 'Perform an exact string replacement inside an existing file.',
        riskCategory: 'write',
        inputSchema: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Target file path.' },
            old_text: { type: 'string', description: 'Exact text to find.' },
            new_text: { type: 'string', description: 'Replacement text.' },
            replace_all: { type: 'boolean', description: 'Replace all occurrences (default false).' },
          },
          required: ['path', 'old_text', 'new_text'],
          additionalProperties: false,
        },
      },
      async execute(args, ctx) {
        const target = resolveSafe(String(args.path ?? ''), ctx, 'write');
        if (!fs.existsSync(target)) {
          throw new Error(`File not found: ${target}`);
        }
        const oldText = String(args.old_text ?? '');
        const newText = String(args.new_text ?? '');
        const replaceAll = Boolean(args.replace_all);
        if (!oldText) {
          throw new Error('old_text must be non-empty.');
        }

        const current = fs.readFileSync(target, 'utf8');
        if (!current.includes(oldText)) {
          throw new Error(`old_text not found in ${target}`);
        }

        const occurrences = current.split(oldText).length - 1;
        if (!replaceAll && occurrences > 1) {
          throw new Error(
            `old_text matched ${occurrences} times in ${target}. Provide more surrounding context or set replace_all=true.`,
          );
        }

        const updated = replaceAll
          ? current.split(oldText).join(newText)
          : current.replace(oldText, newText);
        fs.writeFileSync(target, updated, 'utf8');
        return `Updated ${path.relative(ctx.workspaceRoot, target) || target} (${replaceAll ? occurrences : 1} replacement${occurrences > 1 && replaceAll ? 's' : ''}).`;
      },
    },

    {
      definition: {
        name: 'delete_file',
        description: 'Delete a single file (irreversible; requires explicit confirmation).',
        riskCategory: 'destructive',
        inputSchema: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'File path to delete.' },
          },
          required: ['path'],
          additionalProperties: false,
        },
      },
      async execute(args, ctx) {
        const target = resolveSafe(String(args.path ?? ''), ctx, 'delete');
        if (!fs.existsSync(target)) {
          throw new Error(`File not found: ${target}`);
        }
        const stat = fs.statSync(target);
        if (stat.isDirectory()) {
          throw new Error('delete_file only removes single files, not directories.');
        }
        fs.unlinkSync(target);
        return `Deleted file: ${path.relative(ctx.workspaceRoot, target) || target}`;
      },
    },

    {
      definition: {
        name: 'list_dir',
        description: 'List files and subdirectories in a directory.',
        riskCategory: 'read',
        inputSchema: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Directory path (defaults to workspace root).' },
          },
          additionalProperties: false,
        },
      },
      async execute(args, ctx) {
        const raw = typeof args.path === 'string' && args.path.trim() ? args.path : '.';
        const target = resolveSafe(raw, ctx, 'read');
        const entries = fs.readdirSync(target, { withFileTypes: true });
        entries.sort((a, b) => {
          if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
          return a.name.localeCompare(b.name);
        });
        const lines = entries.slice(0, 300).map((e) => {
          if (e.isDirectory()) return `[DIR]  ${e.name}/`;
          try {
            const st = fs.statSync(path.join(target, e.name));
            return `[FILE] ${e.name} (${st.size} B)`;
          } catch {
            return `[FILE] ${e.name}`;
          }
        });
        return lines.length > 0 ? lines.join('\n') : '(empty directory)';
      },
    },

    {
      definition: {
        name: 'glob_files',
        description: 'Find files matching a glob pattern (e.g., "**/*.ts", "src/*.json") inside a directory.',
        riskCategory: 'read',
        inputSchema: {
          type: 'object',
          properties: {
            pattern: { type: 'string', description: 'Glob pattern.' },
            dir: { type: 'string', description: 'Optional base directory (default workspace root).' },
          },
          required: ['pattern'],
          additionalProperties: false,
        },
      },
      async execute(args, ctx) {
        const baseRaw = typeof args.dir === 'string' && args.dir.trim() ? args.dir : '.';
        const baseDir = resolveSafe(baseRaw, ctx, 'read');
        const pattern = String(args.pattern ?? '**/*');
        const re = globToRegex(pattern);
        const allFiles: string[] = [];
        walkFiles(baseDir, baseDir, allFiles, 5000, ctx.signal);
        const matched = allFiles.filter((f) => re.test(f)).slice(0, 200);
        return matched.length > 0 ? matched.join('\n') : `No files matched pattern: ${pattern}`;
      },
    },

    {
      definition: {
        name: 'grep_files',
        description: 'Search text or regex matches across workspace files.',
        riskCategory: 'read',
        inputSchema: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'Search string or regular expression.' },
            dir: { type: 'string', description: 'Optional directory scope.' },
            is_regex: { type: 'boolean', description: 'Treat query as regex (default false).' },
            case_insensitive: { type: 'boolean', description: 'Case-insensitive match (default false).' },
          },
          required: ['query'],
          additionalProperties: false,
        },
      },
      async execute(args, ctx) {
        const query = String(args.query ?? '');
        if (!query) throw new Error('query must be non-empty.');
        const baseRaw = typeof args.dir === 'string' && args.dir.trim() ? args.dir : '.';
        const baseDir = resolveSafe(baseRaw, ctx, 'read');
        const flags = args.case_insensitive ? 'i' : '';
        const regex = args.is_regex
          ? new RegExp(query, flags)
          : new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);

        const files: string[] = [];
        walkFiles(baseDir, baseDir, files, 3000, ctx.signal);
        const hits: string[] = [];

        for (const rel of files) {
          if (ctx.signal.aborted || hits.length >= 120) break;
          const full = path.join(baseDir, rel);
          try {
            const st = fs.statSync(full);
            if (st.size > 512 * 1024) continue;
            const buf = fs.readFileSync(full);
            if (buf.includes(0)) continue; // Skip binary files.
            const lines = buf.toString('utf8').split('\n');
            for (let i = 0; i < lines.length; i++) {
              const line = lines[i] ?? '';
              if (regex.test(line)) {
                hits.push(`${rel}:${i + 1}: ${line.slice(0, 240)}`);
                if (hits.length >= 120) break;
              }
            }
          } catch {
            // Skip unreadable file.
          }
        }
        return hits.length > 0 ? hits.join('\n') : `No matches found for "${query}".`;
      },
    },
  ];
}
