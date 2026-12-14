import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS } from '../shared/api';
import type { TapestryApi } from '../shared/api';

/** Typed surface exposed to the renderer as `window.tapestry`; every method is one IPC round trip. */
const api: TapestryApi = {
  platform: process.platform,
  getState: () => ipcRenderer.invoke(IPC_CHANNELS.getState),
  saveScript: (path, text) => ipcRenderer.invoke(IPC_CHANNELS.saveScript, path, text),
  createEntity: (input) => ipcRenderer.invoke(IPC_CHANNELS.createEntity, input),
  saveWorkspace: (update) => ipcRenderer.invoke(IPC_CHANNELS.saveWorkspace, update),
  exportScript: (keepDirections) => ipcRenderer.invoke(IPC_CHANNELS.exportScript, keepDirections),
  act: (action) => ipcRenderer.invoke(IPC_CHANNELS.act, action),
  importFile: (entityId, use, text, version) =>
    ipcRenderer.invoke(IPC_CHANNELS.importFile, entityId, use, text, version),
  filmPlan: () => ipcRenderer.invoke(IPC_CHANNELS.filmPlan),
  makeFilm: () => ipcRenderer.invoke(IPC_CHANNELS.makeFilm),
  showFilm: (path) => ipcRenderer.invoke(IPC_CHANNELS.showFilm, path),
  onFilmProgress: (listener) => {
    const handler = (_event: unknown, done: number, total: number): void => listener(done, total);
    ipcRenderer.on(IPC_CHANNELS.filmProgress, handler);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.filmProgress, handler);
  },
  onChange: (listener) => {
    const handler = (): void => listener();
    ipcRenderer.on(IPC_CHANNELS.changed, handler);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.changed, handler);
  },
};

contextBridge.exposeInMainWorld('tapestry', api);
