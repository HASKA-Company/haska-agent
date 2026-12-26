import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { registerSecretForRedaction, unregisterSecretForRedaction } from './redaction.js';

export type VaultBackendKind = 'macos-keychain' | 'windows-dpapi' | 'linux-secret-tool' | 'encrypted-file';

interface EncryptedVaultFile {
  version: 1;
  algorithm: 'aes-256-gcm';
  salt: string;
  entries: Record<string, { iv: string; tag: string; ciphertext: string; updatedAt: string }>;
}

const SERVICE_NAME = 'com.haska.agent.credentials';

function ensureSecureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(dir, 0o700);
  } catch {
    // Ignore on platforms that do not support POSIX chmod.
  }
}

function writeFileSecureAtomic(filePath: string, content: string): void {
  ensureSecureDir(path.dirname(filePath));
  const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, content, { encoding: 'utf8', mode: 0o600 });
  try {
    fs.chmodSync(tmpPath, 0o600);
  } catch {
    // Ignore on Windows.
  }
  fs.renameSync(tmpPath, filePath);
}

function commandAvailable(cmd: string): boolean {
  try {
    const checker = process.platform === 'win32' ? 'where' : 'which';
    execFileSync(checker, [cmd], { stdio: 'ignore', timeout: 2500 });
    return true;
  } catch {
    return false;
  }
}

function resolveWindowsPowerShell(): string {
  return commandAvailable('powershell.exe') ? 'powershell.exe' : 'pwsh.exe';
}

export class CredentialVault {
  private readonly homeDir: string;
  private readonly vaultFile: string;
  private readonly keyFile: string;
  private readonly backend: VaultBackendKind;

  constructor(haskaHome: string, preferredBackend?: 'auto' | 'file') {
    this.homeDir = haskaHome;
    this.vaultFile = path.join(haskaHome, 'vault.enc.json');
    this.keyFile = path.join(haskaHome, '.vault-key');

    const envForced = process.env.HASKA_VAULT_BACKEND;
    if (preferredBackend === 'file' || envForced === 'file') {
      this.backend = 'encrypted-file';
    } else {
      this.backend = this.detectOsBackend();
    }
  }

  private detectOsBackend(): VaultBackendKind {
    if (process.platform === 'darwin' && commandAvailable('security')) {
      return 'macos-keychain';
    }
    if (process.platform === 'win32' && (commandAvailable('powershell.exe') || commandAvailable('pwsh.exe'))) {
      return 'windows-dpapi';
    }
    if (
      process.platform === 'linux' &&
      Boolean(process.env.DBUS_SESSION_BUS_ADDRESS) &&
      commandAvailable('secret-tool')
    ) {
      return 'linux-secret-tool';
    }
    return 'encrypted-file';
  }

  public getBackendKind(): VaultBackendKind {
    return this.backend;
  }

  public setKey(providerId: string, apiKey: string): void {
    const sanitizedId = this.validateProviderId(providerId);
    const trimmed = apiKey.trim();
    if (!trimmed) {
      throw new Error('API key cannot be empty.');
    }

    registerSecretForRedaction(trimmed);

    if (this.backend === 'macos-keychain') {
      try {
        // Use interactive stdin mode (`security -i`) so the secret never appears in process argv.
        const escapedSecret = trimmed.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
        const cmdLine = `add-generic-password -U -a "${sanitizedId}" -s "${SERVICE_NAME}" -w "${escapedSecret}"\n`;
        execFileSync('security', ['-i'], {
          input: cmdLine,
          stdio: ['pipe', 'ignore', 'ignore'],
          timeout: 5000,
        });
        this.recordProviderIndex(sanitizedId, true);
        return;
      } catch {
        // Fall through to encrypted file vault if keychain is locked/headless.
      }
    }

    if (this.backend === 'linux-secret-tool') {
      try {
        execFileSync(
          'secret-tool',
          ['store', '--label', `HASKA Agent (${sanitizedId})`, 'service', SERVICE_NAME, 'provider', sanitizedId],
          { input: trimmed, stdio: ['pipe', 'ignore', 'ignore'], timeout: 5000 },
        );
        this.recordProviderIndex(sanitizedId, true);
        return;
      } catch {
        // Fall through to encrypted file vault if secret service is unavailable.
      }
    }

    if (this.backend === 'windows-dpapi') {
      try {
        const dpapiPath = path.join(this.homeDir, `cred_${sanitizedId}.dpapi`);
        const tmpPath = `${dpapiPath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
        ensureSecureDir(this.homeDir);

        // Pass the secret strictly via stdin and target paths via env vars:
        // - Zero secrets in process command-line arguments.
        // - Safe with spaces & Unicode in user profile paths.
        // - Explicitly loads System.Security assembly for Windows PowerShell 5.1 compatibility.
        const script = [
          'Add-Type -AssemblyName System.Security',
          '[Console]::InputEncoding = [System.Text.Encoding]::UTF8',
          '$secret = [Console]::In.ReadToEnd()',
          '$bytes = [System.Text.Encoding]::UTF8.GetBytes($secret)',
          '$protected = [System.Security.Cryptography.ProtectedData]::Protect($bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
          '[System.IO.File]::WriteAllBytes($env:HASKA_DPAPI_TMP, $protected)',
          'Move-Item -Force -LiteralPath $env:HASKA_DPAPI_TMP -Destination $env:HASKA_DPAPI_TARGET',
        ].join('; ');

        execFileSync(resolveWindowsPowerShell(), ['-NoProfile', '-NonInteractive', '-Command', script], {
          input: trimmed,
          stdio: ['pipe', 'ignore', 'ignore'],
          timeout: 10_000,
          env: {
            ...process.env,
            HASKA_DPAPI_TMP: tmpPath,
            HASKA_DPAPI_TARGET: dpapiPath,
          },
        });
        this.recordProviderIndex(sanitizedId, true);
        return;
      } catch {
        // Fall through to encrypted file vault if DPAPI is unavailable in a restricted container.
      }
    }

    this.setKeyInEncryptedFile(sanitizedId, trimmed);
  }

  public getKey(providerId: string): string | null {
    const sanitizedId = this.validateProviderId(providerId);

    if (this.backend === 'macos-keychain') {
      try {
        const val = execFileSync(
          'security',
          ['find-generic-password', '-a', sanitizedId, '-s', SERVICE_NAME, '-w'],
          { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 },
        ).trim();
        if (val) {
          registerSecretForRedaction(val);
          return val;
        }
      } catch {
        // Check fallback file below.
      }
    }

    if (this.backend === 'linux-secret-tool') {
      try {
        const val = execFileSync(
          'secret-tool',
          ['lookup', 'service', SERVICE_NAME, 'provider', sanitizedId],
          { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 },
        ).trim();
        if (val) {
          registerSecretForRedaction(val);
          return val;
        }
      } catch {
        // Check fallback file below.
      }
    }

    if (this.backend === 'windows-dpapi') {
      const dpapiPath = path.join(this.homeDir, `cred_${sanitizedId}.dpapi`);
      if (fs.existsSync(dpapiPath)) {
        try {
          const script = [
            'Add-Type -AssemblyName System.Security',
            '$protected = [System.IO.File]::ReadAllBytes($env:HASKA_DPAPI_TARGET)',
            '$bytes = [System.Security.Cryptography.ProtectedData]::Unprotect($protected, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
            '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
            '[Console]::Out.Write([System.Text.Encoding]::UTF8.GetString($bytes))',
          ].join('; ');
          const val = execFileSync(resolveWindowsPowerShell(), ['-NoProfile', '-NonInteractive', '-Command', script], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
            timeout: 10_000,
            env: {
              ...process.env,
              HASKA_DPAPI_TARGET: dpapiPath,
            },
          }).trim();
          if (val) {
            registerSecretForRedaction(val);
            return val;
          }
        } catch {
          // Check fallback file below.
        }
      }
    }

    const fromFile = this.getKeyFromEncryptedFile(sanitizedId);
    if (fromFile) {
      registerSecretForRedaction(fromFile);
    }
    return fromFile;
  }

  public deleteKey(providerId: string): boolean {
    const sanitizedId = this.validateProviderId(providerId);
    const existing = this.getKey(sanitizedId);
    if (existing) {
      unregisterSecretForRedaction(existing);
    }

    let removed = false;
    if (this.backend === 'macos-keychain') {
      try {
        execFileSync('security', ['delete-generic-password', '-a', sanitizedId, '-s', SERVICE_NAME], {
          stdio: 'ignore',
          timeout: 5000,
        });
        removed = true;
      } catch {
        // Ignore if not stored in keychain.
      }
    } else if (this.backend === 'linux-secret-tool') {
      try {
        execFileSync('secret-tool', ['clear', 'service', SERVICE_NAME, 'provider', sanitizedId], {
          stdio: 'ignore',
          timeout: 5000,
        });
        removed = true;
      } catch {
        // Ignore.
      }
    } else if (this.backend === 'windows-dpapi') {
      const dpapiPath = path.join(this.homeDir, `cred_${sanitizedId}.dpapi`);
      if (fs.existsSync(dpapiPath)) {
        fs.unlinkSync(dpapiPath);
        removed = true;
      }
    }

    this.recordProviderIndex(sanitizedId, false);
    if (this.deleteKeyFromEncryptedFile(sanitizedId)) {
      removed = true;
    }
    return removed;
  }

  public hasKey(providerId: string): boolean {
    return this.getKey(providerId) !== null;
  }

  public listConfiguredProviders(): string[] {
    const ids = new Set<string>();
    const vault = this.readVaultFile();
    if (vault) {
      for (const k of Object.keys(vault.entries)) ids.add(k);
    }
    const indexPath = path.join(this.homeDir, 'vault-index.json');
    if (fs.existsSync(indexPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(indexPath, 'utf8')) as string[];
        if (Array.isArray(parsed)) {
          for (const k of parsed) ids.add(k);
        }
      } catch {
        // Ignore corrupted index.
      }
    }
    return [...ids].sort();
  }

  private validateProviderId(providerId: string): string {
    const cleaned = providerId.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(cleaned)) {
      throw new Error(`Invalid provider identifier: ${providerId}`);
    }
    return cleaned;
  }

  private recordProviderIndex(providerId: string, present: boolean): void {
    const indexPath = path.join(this.homeDir, 'vault-index.json');
    const set = new Set<string>();
    if (fs.existsSync(indexPath)) {
      try {
        const arr = JSON.parse(fs.readFileSync(indexPath, 'utf8')) as string[];
        if (Array.isArray(arr)) arr.forEach((v) => set.add(v));
      } catch {
        // Ignore.
      }
    }
    if (present) set.add(providerId);
    else set.delete(providerId);
    writeFileSecureAtomic(indexPath, JSON.stringify([...set].sort(), null, 2));
  }

  private getOrCreateMasterSecret(): Buffer {
    ensureSecureDir(this.homeDir);
    if (!fs.existsSync(this.keyFile)) {
      const secret = crypto.randomBytes(32).toString('hex');
      writeFileSecureAtomic(this.keyFile, secret);
    }
    const secretHex = fs.readFileSync(this.keyFile, 'utf8').trim();
    const machineContext = `${os.hostname()}:${os.userInfo().username}:${this.homeDir}`;
    return crypto.createHash('sha256').update(secretHex).update(machineContext).digest();
  }

  private deriveAesKey(saltHex: string): Buffer {
    const master = this.getOrCreateMasterSecret();
    return crypto.scryptSync(master, Buffer.from(saltHex, 'hex'), 32);
  }

  private readVaultFile(): EncryptedVaultFile | null {
    if (!fs.existsSync(this.vaultFile)) return null;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.vaultFile, 'utf8')) as EncryptedVaultFile;
      if (parsed && parsed.version === 1 && parsed.algorithm === 'aes-256-gcm' && parsed.entries) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  }

  private setKeyInEncryptedFile(providerId: string, value: string): void {
    const vault: EncryptedVaultFile = this.readVaultFile() ?? {
      version: 1,
      algorithm: 'aes-256-gcm',
      salt: crypto.randomBytes(16).toString('hex'),
      entries: {},
    };
    const key = this.deriveAesKey(vault.salt);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();

    vault.entries[providerId] = {
      iv: iv.toString('hex'),
      tag: tag.toString('hex'),
      ciphertext: encrypted.toString('hex'),
      updatedAt: new Date().toISOString(),
    };

    writeFileSecureAtomic(this.vaultFile, JSON.stringify(vault, null, 2));
  }

  private getKeyFromEncryptedFile(providerId: string): string | null {
    const vault = this.readVaultFile();
    if (!vault) return null;
    const entry = vault.entries[providerId];
    if (!entry) return null;
    try {
      const key = this.deriveAesKey(vault.salt);
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(entry.iv, 'hex'));
      decipher.setAuthTag(Buffer.from(entry.tag, 'hex'));
      const plain = Buffer.concat([
        decipher.update(Buffer.from(entry.ciphertext, 'hex')),
        decipher.final(),
      ]);
      return plain.toString('utf8');
    } catch {
      return null;
    }
  }

  private deleteKeyFromEncryptedFile(providerId: string): boolean {
    const vault = this.readVaultFile();
    if (!vault || !vault.entries[providerId]) return false;
    delete vault.entries[providerId];
    writeFileSecureAtomic(this.vaultFile, JSON.stringify(vault, null, 2));
    return true;
  }
}
