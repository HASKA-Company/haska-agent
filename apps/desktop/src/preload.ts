import { contextBridge, ipcRenderer } from 'electron';

const serverUrl = process.env.HASKA_DESKTOP_API_BASE || '';
const serverToken = process.env.HASKA_DESKTOP_TOKEN || '';
const portableMode = process.env.HASKA_PORTABLE_MODE === '1';

contextBridge.exposeInMainWorld('haskaDesktop', {
  apiBase: serverUrl,
  token: serverToken,
  appVersion: '0.2.0',
  platform: process.platform,
  portableMode,
  pickWorkspaceFolder: (): Promise<string | null> => ipcRenderer.invoke('haska:pick-workspace-folder'),
});
