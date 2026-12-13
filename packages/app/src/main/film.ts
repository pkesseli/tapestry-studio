import { join, relative } from 'node:path';
import { assembleFilm, ffmpegAvailable, ffmpegTools } from '@tapestry/media';
import type { ProjectService } from '@tapestry/service';
import { BrowserWindow, ipcMain, shell } from 'electron';
import { IPC_CHANNELS } from '../shared/api';
import type { FilmResult } from '../shared/api';

/** Folder inside the project where finished films go. */
const EXPORTS = 'exports';

/**
 * A file name from the project name: letters, digits, spaces, dots, dashes and underscores only.
 * @param name Project name.
 */
const fileName = (name: string) =>
  `${name.replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'Film'}.mp4`;

/**
 * Answers the film calls: what the film would be made of, putting it together with ffmpeg, and showing the file.
 * ffmpeg comes from `TAPESTRY_FFMPEG` or PATH (development: the project's conda environment has it).
 * @param service The open project.
 * @param folder Absolute path of the project folder.
 */
export function registerFilmIpc(service: ProjectService, folder: string): void {
  const tools = ffmpegTools(process.env);
  let busy = false;
  ipcMain.handle(IPC_CHANNELS.filmPlan, () => service.filmPlan());
  ipcMain.handle(IPC_CHANNELS.makeFilm, async (): Promise<FilmResult> => {
    if (busy) throw new Error('The film is already being put together');
    if (!(await ffmpegAvailable(tools))) {
      throw new Error(
        'Making the film needs ffmpeg. Install it (for example "conda install -c conda-forge ffmpeg") or set TAPESTRY_FFMPEG to its path.',
      );
    }
    busy = true;
    try {
      const plan = service.filmPlan();
      const output = join(folder, EXPORTS, fileName(plan.title));
      const seconds = await assembleFilm(plan.scenes, {
        tools,
        root: folder,
        output,
        onProgress: (done, total) => {
          for (const window of BrowserWindow.getAllWindows())
            window.webContents.send(IPC_CHANNELS.filmProgress, done, total);
        },
      });
      return { path: relative(folder, output).replace(/\\/g, '/'), seconds };
    } finally {
      busy = false;
    }
  });
  ipcMain.handle(IPC_CHANNELS.showFilm, (_event, path: unknown) => {
    if (typeof path !== 'string' || !path.startsWith(`${EXPORTS}/`) || path.includes('..')) {
      throw new Error('Invalid film');
    }
    shell.showItemInFolder(join(folder, path));
  });
}
