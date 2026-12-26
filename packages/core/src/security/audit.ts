import fs from 'node:fs';
import path from 'node:path';
import type { AuditEntry } from '../types/index.js';
import { redactObject, redactText } from './redaction.js';

export class AuditLogger {
  private readonly logFile: string;

  constructor(haskaHome: string) {
    const logsDir = path.join(haskaHome, 'logs');
    fs.mkdirSync(logsDir, { recursive: true, mode: 0o700 });
    this.logFile = path.join(logsDir, 'audit.jsonl');
  }

  public getLogPath(): string {
    return this.logFile;
  }

  public record(entry: Omit<AuditEntry, 'timestamp'>): AuditEntry {
    const sanitized: AuditEntry = {
      timestamp: new Date().toISOString(),
      sessionId: entry.sessionId,
      category: entry.category,
      action: redactText(entry.action),
      outcome: entry.outcome,
      details: redactObject(entry.details),
    };

    try {
      fs.appendFileSync(this.logFile, `${JSON.stringify(sanitized)}\n`, {
        encoding: 'utf8',
        mode: 0o600,
      });
    } catch {
      // Never crash execution due to audit I/O edge cases.
    }
    return sanitized;
  }

  public readRecent(limit = 100): AuditEntry[] {
    if (!fs.existsSync(this.logFile)) return [];
    try {
      const lines = fs.readFileSync(this.logFile, 'utf8').trim().split('\n').filter(Boolean);
      return lines
        .slice(-limit)
        .map((line) => JSON.parse(line) as AuditEntry);
    } catch {
      return [];
    }
  }
}
