import crypto from 'node:crypto';
import fs from 'node:fs';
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
let engineShutdown: (() => Promise<void>) | null = null;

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

async function bootLocalEngine(): Promise<RunningDaemon> {
  const engine = new AgentEngine();
  await engine.init();
  engineShutdown = () => engine.shutdown();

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

async function createMainWindow(): Promise<void> {
  daemon = await bootLocalEngine();

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 900,
    minHeight: 620,
    title: 'HASKA Agent',
    backgroundColor: '#0b0f14',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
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

app.whenReady().then(() => {
  void createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createMainWindow();
    }
  });
});

app.on('window-all-closed', async () => {
  if (daemon) {
    await daemon.close().catch(() => {});
    daemon = null;
  }
  if (engineShutdown) {
    await engineShutdown().catch(() => {});
    engineShutdown = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
