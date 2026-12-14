import { ENTITY_FOLDERS, WorkspaceSchema } from '@tapestry/core';
import type { EntityKind, Workspace } from '@tapestry/core';
import { IMPORTABLE, MAX_IMPORT_BYTES, parseTakeAction } from '@tapestry/service';
import type { ProjectService } from '@tapestry/service';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { BrowserWindow, app, dialog, ipcMain } from 'electron';
import { IPC_CHANNELS } from '../shared/api';

/**
 * Checks untrusted IPC input: the renderer is sandboxed but its messages are still validated at the boundary.
 * @param value Anything received over IPC.
 */
function isEntityInput(
  value: unknown,
): value is { kind: EntityKind; name: string; description?: string } {
  if (typeof value !== 'object' || value === null) return false;
  const { kind, name, description } = value as Record<string, unknown>;
  return (
    typeof kind === 'string' &&
    kind in ENTITY_FOLDERS &&
    typeof name === 'string' &&
    (description === undefined || typeof description === 'string')
  );
}

/**
 * Answers the renderer's calls by delegating to the project service.
 * @param service The open project.
 */
export function registerIpc(service: ProjectService): void {
  service.onChange(() => {
    for (const window of BrowserWindow.getAllWindows())
      window.webContents.send(IPC_CHANNELS.changed);
  });
  ipcMain.handle(IPC_CHANNELS.getState, () => service.state());
  ipcMain.handle(IPC_CHANNELS.act, (_event, value: unknown) => {
    const action = parseTakeAction(value);
    if (!action) throw new Error('Invalid action');
    return service.act(action);
  });
  ipcMain.handle(IPC_CHANNELS.saveScript, (_event, path: unknown, text: unknown) => {
    if (typeof path !== 'string' || typeof text !== 'string') throw new Error('Invalid script');
    return service.saveScript(path, text);
  });
  ipcMain.handle(IPC_CHANNELS.saveWorkspace, (_event, update: unknown) => {
    const parsed = WorkspaceSchema.partial().safeParse(update);
    if (!parsed.success) throw new Error('Invalid workspace');
    const defined = Object.entries(parsed.data).filter(([, value]) => value !== undefined);
    return service.saveWorkspace(Object.fromEntries(defined) as Partial<Workspace>);
  });
  ipcMain.handle(IPC_CHANNELS.exportScript, async (_event, keepDirections: unknown) => {
    const text = service.exportScript({ keepDirections: keepDirections === true });
    const name = service.state().projectName.replace(/[^\p{L}\p{N} ._-]/gu, '') || 'Screenplay';
    const result = await dialog.showSaveDialog({
      title: 'Export script',
      defaultPath: join(app.getPath('documents'), `${name}.fountain`),
      filters: [{ name: 'Fountain screenplay', extensions: ['fountain', 'txt'] }],
    });
    if (result.canceled || !result.filePath) return { saved: false };
    await writeFile(result.filePath, text, 'utf8');
    return { saved: true, path: result.filePath };
  });
  ipcMain.handle(
    IPC_CHANNELS.importFile,
    async (_event, entityId: unknown, use: unknown, text: unknown, version: unknown) => {
      if (typeof entityId !== 'string' || (use !== 'picture' && use !== 'voice'))
        throw new Error('Invalid import');
      if (text !== undefined && (typeof text !== 'string' || text.length > 1000))
        throw new Error('Invalid import');
      if (version !== undefined && (typeof version !== 'string' || version.length > 200))
        throw new Error('Invalid import');
      // The file is chosen here, in the main process: the renderer never names a path to read.
      const result = await dialog.showOpenDialog({
        title: use === 'picture' ? 'Bring in a photo' : 'Bring in a voice recording',
        properties: ['openFile'],
        filters: [
          { name: use === 'picture' ? 'Pictures' : 'Recordings', extensions: [...IMPORTABLE[use]] },
        ],
      });
      const file = result.filePaths[0];
      if (result.canceled || !file) return undefined;
      if ((await stat(file)).size > MAX_IMPORT_BYTES)
        throw new Error('That file is larger than 50 MB');
      return service.importFile({
        entityId,
        use,
        fileName: basename(file),
        bytes: new Uint8Array(await readFile(file)),
        ...(typeof text === 'string' && { text }),
        ...(typeof version === 'string' && { version }),
      });
    },
  );
  ipcMain.handle(IPC_CHANNELS.createEntity, (_event, input: unknown) => {
    if (!isEntityInput(input)) throw new Error('Invalid entity');
    return service.createEntity(input);
  });
}
