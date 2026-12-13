import type { NewEntityInput, Workspace } from '@tapestry/core';
import type { FilmPlan, StudioState, TakeAction } from '@tapestry/service';

/** Names of the IPC channels between the renderer and the main process. One per use case. */
export const IPC_CHANNELS = {
  getState: 'studio:get-state',
  saveScript: 'studio:save-script',
  createEntity: 'studio:create-entity',
  saveWorkspace: 'studio:save-workspace',
  exportScript: 'studio:export-script',
  act: 'studio:act',
  filmPlan: 'studio:film-plan',
  makeFilm: 'studio:make-film',
  showFilm: 'studio:show-film',
  /** Sent by the main process while the film is being put together: steps done and total. */
  filmProgress: 'studio:film-progress',
  /** Sent by the main process (not invoked by the renderer) when background work changed something. */
  changed: 'studio:changed',
} as const;

/** A finished film. */
export interface FilmResult {
  /** Project-relative path of the video file. */
  path: string;
  /** Its length. */
  seconds: number;
}

/**
 * The only way the interface reaches the project. The renderer gets this as `window.tapestry`; the main process
 * answers each call by delegating to `@tapestry/service`. Keep it narrow and free of Electron types so the same
 * contract can later be served to a remote client.
 */
export interface TapestryApi {
  /** Operating system name (`darwin`, `win32`, `linux`), for display of shortcuts. */
  platform: string;
  /** Current state of the open project. */
  getState(): Promise<StudioState>;
  /**
   * Stores new screenplay text.
   * @param path Project-relative script path from the state.
   * @param text Complete new text.
   */
  saveScript(path: string, text: string): Promise<StudioState>;
  /**
   * Adds a character, place or prop.
   * @param input Kind, name and optional description.
   */
  createEntity(input: NewEntityInput): Promise<StudioState>;
  /**
   * Remembers where the user is working (scene, cursor, folded acts). Only the given fields change.
   * @param update Fields to change.
   */
  saveWorkspace(update: Partial<Workspace>): Promise<StudioState>;
  /**
   * Asks where to save a clean copy of the screenplay and writes it there.
   * @param keepDirections Keep `[[direction: ...]]` notes (for the crew); otherwise leave them out.
   * @returns Whether a file was written (false when the user cancelled) and where.
   */
  exportScript(keepDirections: boolean): Promise<{ saved: boolean; path?: string }>;
  /**
   * Does something with shots and their takes (make shots or a whole scene, make a final, accept, try again, retry,
   * stop). Work runs in the background; {@link onChange} reports progress.
   * @param action What to do.
   */
  act(action: TakeAction): Promise<StudioState>;
  /** What the film would be made of right now, and what is missing. */
  filmPlan(): Promise<FilmPlan>;
  /** Puts the film together from everything made so far (needs ffmpeg). */
  makeFilm(): Promise<FilmResult>;
  /**
   * Shows a finished film in the file manager.
   * @param path Project-relative path from {@link makeFilm}.
   */
  showFilm(path: string): Promise<void>;
  /**
   * Listens for progress while the film is put together.
   * @param listener Called with steps done and the total.
   * @returns A function that stops listening.
   */
  onFilmProgress(listener: (done: number, total: number) => void): () => void;
  /**
   * Listens for changes made by background work (a take finished or failed).
   * @param listener Called with no arguments; ask for the state again.
   * @returns A function that stops listening.
   */
  onChange(listener: () => void): () => void;
}
