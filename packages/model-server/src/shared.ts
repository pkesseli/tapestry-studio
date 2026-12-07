import { existsSync } from 'node:fs';

/**
 * The real models, as commands taken from the spike's working recipes (spikes/mac/INSTALL-LOG.md). Argument lists are
 * verified through the server on the Mac on 2026-12-06 (see `doc/readme/providers.md`, "Models on a second computer").
 */
export interface MacLayout {
  /** Folder with the model installs (`~/tapestry-spikes` from the spike). */
  models: string;
  /** Root of this repository (helper scripts live in it). */
  repo: string;
}

/** Frame rate of both video models. */
export const FPS = 24;

/**
 * Frame counts the video models accept: `step * k + offset`.
 * @param seconds Wanted length.
 * @param step Grid step (LTX 8, MiniMax H3 17).
 * @param offset Grid offset (LTX 1, MiniMax H3 5).
 */
export function frameCount(seconds: number, step: number, offset: number): number {
  const wanted = Math.round(seconds * FPS);
  // Round up to the grid, so a clip is not cut short, but let a hair over a grid point stay on it.
  return Math.max(1, Math.ceil((wanted - offset) / step - 0.1)) * step + offset;
}

/**
 * A prompt that a command-line tool cannot mistake for an option.
 * @param prompt The prompt.
 */
export const safePrompt = (prompt: string): string =>
  prompt.startsWith('-') ? ` ${prompt}` : prompt;

/**
 * The first reason a runner cannot run: a missing program or model folder.
 * @param needed Files or folders that must exist.
 */
export function missing(needed: string[]): string | undefined {
  const absent = needed.find((path) => !existsSync(path));
  return absent === undefined ? undefined : `Not installed: ${absent}`;
}
