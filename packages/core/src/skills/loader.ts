import fs from 'node:fs';
import path from 'node:path';
import type { SkillDocument, SkillMetadata } from '../types/index.js';
import type { RegisteredTool } from '../tools/filesystem.js';

function parseSkillFrontmatter(raw: string, fallbackName: string): { name: string; description: string; body: string } {
  const fmMatch = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!fmMatch) {
    const firstHeading = raw.match(/^#\s+(.+)$/m)?.[1]?.trim();
    return {
      name: fallbackName,
      description: firstHeading || `Skill instructions from ${fallbackName}`,
      body: raw.trim(),
    };
  }

  const header = fmMatch[1] ?? '';
  const body = (fmMatch[2] ?? '').trim();
  let name = fallbackName;
  let description = '';

  for (const line of header.split(/\r?\n/)) {
    const m = line.match(/^([a-zA-Z0-9_-]+)\s*:\s*(.+)$/);
    if (!m) continue;
    const key = m[1]?.trim().toLowerCase();
    const val = (m[2] ?? '').trim().replace(/^["']|["']$/g, '');
    if (key === 'name' && val) name = val;
    if (key === 'description' && val) description = val;
  }

  return {
    name,
    description: description || `Skill: ${name}`,
    body,
  };
}

function scanSkillsDirectory(dir: string, source: 'workspace' | 'user'): SkillMetadata[] {
  if (!fs.existsSync(dir)) return [];
  const results: SkillMetadata[] = [];
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const skillMd = path.join(dir, entry.name, 'SKILL.md');
    if (!fs.existsSync(skillMd)) continue;
    try {
      const raw = fs.readFileSync(skillMd, 'utf8');
      const parsed = parseSkillFrontmatter(raw, entry.name);
      results.push({
        name: parsed.name,
        description: parsed.description,
        filePath: skillMd,
        source,
      });
    } catch {
      // Skip unreadable skill files.
    }
  }
  return results;
}

export function discoverSkills(workspaceRoot: string, haskaHome: string): SkillMetadata[] {
  const candidates: SkillMetadata[] = [
    ...scanSkillsDirectory(path.join(workspaceRoot, '.haska', 'skills'), 'workspace'),
    ...scanSkillsDirectory(path.join(workspaceRoot, '.agents', 'skills'), 'workspace'),
    ...scanSkillsDirectory(path.join(haskaHome, 'skills'), 'user'),
  ];

  const byName = new Map<string, SkillMetadata>();
  for (const skill of candidates) {
    if (!byName.has(skill.name)) {
      byName.set(skill.name, skill);
    }
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function loadSkillByName(
  name: string,
  workspaceRoot: string,
  haskaHome: string,
): SkillDocument | null {
  const all = discoverSkills(workspaceRoot, haskaHome);
  const found = all.find((s) => s.name.toLowerCase() === name.trim().toLowerCase());
  if (!found) return null;
  const raw = fs.readFileSync(found.filePath, 'utf8');
  const parsed = parseSkillFrontmatter(raw, found.name);
  return {
    ...found,
    content: parsed.body,
  };
}

export function createSkillTool(): RegisteredTool {
  return {
    definition: {
      name: 'load_skill',
      description: 'Load the full SKILL.md instructions for an available skill on demand.',
      riskCategory: 'read',
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Exact skill name from available skills list.' },
        },
        required: ['name'],
        additionalProperties: false,
      },
    },
    async execute(args, ctx) {
      const name = String(args.name ?? '').trim();
      const doc = loadSkillByName(name, ctx.workspaceRoot, ctx.haskaHome);
      if (!doc) {
        const available = discoverSkills(ctx.workspaceRoot, ctx.haskaHome).map((s) => s.name);
        throw new Error(
          `Skill "${name}" not found. Available skills: ${available.length > 0 ? available.join(', ') : '(none)'}`,
        );
      }
      return `# Skill: ${doc.name}\nSource: ${doc.filePath}\n\n${doc.content}`;
    },
  };
}
