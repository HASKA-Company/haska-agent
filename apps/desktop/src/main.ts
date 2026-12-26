import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { AgentEngine } from '@haska-agent/core';
import { startHaskaServer } from '@haska-agent/server';

interface RunningDaemon {
  url: string;
  token: string;
  close: () => Promise<void>;
}

let mainWindow: BrowserWindow | null = null;
let daemon: RunningDaemon | null = null;
let engineInstance: AgentEngine | null = null;
let shuttingDown = false;

// Register proper Windows AppUserModelID for Start Menu, taskbar, and OS integration.
if (process.platform === 'win32') {
  app.setAppUserModelId('com.haska.agent');
}

function isWritableDirectory(dir: string): boolean {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, `.haska-write-probe-${process.pid}`);
    fs.writeFileSync(probe, 'ok', 'utf8');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

/**
 * Configures portable data isolation safely when launched from the Windows Portable
 * executable (`PORTABLE_EXECUTABLE_DIR`) or via `--portable-dir=<path>`.
 * Never overwrites existing user data or installed ~/.haska-agent state.
 */
function configurePortableEnvironment(): { portable: boolean; haskaHomeOverride?: string } {
  const argDir = process.argv.find((a) => a.startsWith('--portable-dir='))?.slice('--portable-dir='.length);
  const portableBase = argDir || process.env.PORTABLE_EXECUTABLE_DIR;
  if (!portableBase) {
    return { portable: false };
  }

  process.env.HASKA_PORTABLE_MODE = '1';

  // Respect explicit user HASKA_HOME override if set.
  if (process.env.HASKA_HOME && process.env.HASKA_HOME.trim().length > 0) {
    return { portable: true, haskaHomeOverride: process.env.HASKA_HOME.trim() };
  }

  const sideBySideDir = path.join(portableBase, 'haska-agent-data');
  if (isWritableDirectory(sideBySideDir)) {
    process.env.HASKA_HOME = sideBySideDir;
    return { portable: true, haskaHomeOverride: sideBySideDir };
  }

  // Fallback when running portable exe from a read-only location (e.g., locked USB or CD):
  // keep isolated from installed ~/.haska-agent so nothing is overwritten.
  const fallbackBase =
    process.platform === 'win32'
      ? path.join(process.env.LOCALAPPDATA || os.homedir(), 'HASKA-Agent-Portable')
      : path.join(os.homedir(), '.haska-agent-portable');
  fs.mkdirSync(fallbackBase, { recursive: true });
  process.env.HASKA_HOME = fallbackBase;
  return { portable: true, haskaHomeOverride: fallbackBase };
}

function resolveWebDistDir(): string {
  const candidates = [
    path.join(process.resourcesPath, 'web'),
    path.resolve(__dirname, '../../web/dist'),
    path.resolve(process.cwd(), 'apps/web/dist'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  return candidates[1]!;
}

function resolveAppIcon(): string | undefined {
  const iconName = process.platform === 'win32' ? 'icon.ico' : 'icon.png';
  const candidates = [
    path.resolve(__dirname, '../build', iconName),
    path.join(process.resourcesPath, iconName),
    path.resolve(process.cwd(), 'apps/desktop/build', iconName),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

async function bootLocalEngine(): Promise<RunningDaemon> {
  const portableInfo = configurePortableEnvironment();
  const engine = new AgentEngine({
    haskaHome: portableInfo.haskaHomeOverride,
  });
  await engine.init();
  engineInstance = engine;

  const token = crypto.randomBytes(32).toString('hex');
  const webDistDir = resolveWebDistDir();
  const running = await startHaskaServer({
    engine,
    host: '127.0.0.1',
    port: 0,
    authToken: token,
    webDistDir,
  });

  process.env.HASKA_DESKTOP_API_BASE = running.url;
  process.env.HASKA_DESKTOP_TOKEN = running.token;
  return running;
}

async function gracefulShutdown(): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  if (daemon) {
    await daemon.close().catch(() => {});
    daemon = null;
  }
  if (engineInstance) {
    await engineInstance.shutdown().catch(() => {});
    engineInstance = null;
  }
}

async function runHeadlessSmokeVerify(): Promise<void> {
  const outArg = process.argv.find((a) => a.startsWith('--smoke-output='))?.slice('--smoke-output='.length);
  const writeResult = (payload: Record<string, unknown>) => {
    const text = `${JSON.stringify(payload)}\n`;
    if (outArg) {
      fs.mkdirSync(path.dirname(outArg), { recursive: true });
      fs.writeFileSync(outArg, text, 'utf8');
    }
    process.stdout.write(text);
  };

  try {
    daemon = await bootLocalEngine();
    const healthRes = await fetch(`${daemon.url}/api/health`, {
      headers: { authorization: `Bearer ${daemon.token}` },
    });
    if (!healthRes.ok) {
      throw new Error(`Health endpoint failed with HTTP ${healthRes.status}`);
    }
    const health = (await healthRes.json()) as Record<string, unknown>;
    const sessRes = await fetch(`${daemon.url}/api/sessions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${daemon.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ title: 'Desktop Smoke Session' }),
    });
    if (!sessRes.ok) {
      throw new Error(`Session creation failed with HTTP ${sessRes.status}`);
    }
    const sessJson = (await sessRes.json()) as { session: { id: string } };
    writeResult({ smokeOk: true, health, createdSessionId: sessJson.session.id });
    await gracefulShutdown();
    app.exit(0);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    writeResult({ smokeOk: false, error: msg });
    process.stderr.write(`Desktop smoke verification failed: ${msg}\n`);
    await gracefulShutdown();
    app.exit(1);
  }
}

async function createMainWindow(): Promise<void> {
  daemon = await bootLocalEngine();

  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 920,
    minHeight: 620,
    title: 'HASKA Agent',
    icon: resolveAppIcon(),
    backgroundColor: '#070b10',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  await mainWindow.loadURL(daemon.url);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.handle('haska:pick-workspace-folder', async () => {
  const res = await dialog.showOpenDialog({
    properties: ['openDirectory', 'createDirectory'],
    title: 'Select Workspace Directory',
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  return res.filePaths[0] ?? null;
});

const isSmokeMode = process.argv.includes('--smoke-verify');

if (!isSmokeMode) {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  } else {
    app.on('second-instance', () => {
      if (mainWindow) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.focus();
      }
    });
  }
}

app.whenReady().then(() => {
  if (isSmokeMode) {
    void runHeadlessSmokeVerify();
    return;
  }
  void createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  void gracefulShutdown();
});

app.on('window-all-closed', async () => {
  await gracefulShutdown();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

process.once('SIGINT', () => {
  void gracefulShutdown().finally(() => app.exit(0));
});
process.once('SIGTERM', () => {
  void gracefulShutdown().finally(() => app.exit(0));
});
