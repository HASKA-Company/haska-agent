import { contextBridge, ipcRenderer } from 'electron';

const serverUrl = process.env.HASKA_DESKTOP_API_BASE || '';
const serverToken = process.env.HASKA_DESKTOP_TOKEN || '';

contextBridge.exposeInMainWorld('haskaDesktop', {
  apiBase: serverUrl,
  token: serverToken,
  appVersion: '0.1.0',
  pickWorkspaceFolder: (): Promise<string | null> => ipcRenderer.invoke('haska:pick-workspace-folder'),
});
