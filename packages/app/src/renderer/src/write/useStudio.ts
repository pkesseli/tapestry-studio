import type { Estimate, NewEntityInput, Quality, Workspace } from '@tapestry/core';
import type { StudioState, TakeAction } from '@tapestry/service';
import { useCallback, useEffect, useRef, useState } from 'react';
import { plainError } from './failure-words';

/** How long typing must pause before the screenplay is saved. */
const SAVE_DELAY_MS = 500;

/** Whether the latest text has reached the disk. */
export type SaveStatus = 'saved' | 'saving' | 'failed';

/** What the Write section works with. */
export interface Studio {
  /** Cast and derived scenes, as last confirmed by the project. */
  state: StudioState;
  /** The screenplay text, always current (it leads the saved copy by at most a moment). */
  text: string;
  saveStatus: SaveStatus;
  /** A problem to show the user, if the last action failed. */
  error: string | null;
  /** Hides the error. */
  clearError(): void;
  /**
   * Records an edit and schedules saving it.
   * @param next Complete new text.
   */
  edit(next: string): void;
  /**
   * Adds a character, place or prop; resolves when the cast has been updated.
   * @param input Kind, name and optional description.
   */
  addEntity(input: NewEntityInput): Promise<void>;
  /** Where the user was working last, kept up to date as it changes. */
  workspace: Workspace;
  /**
   * Remembers where the user is working (shown at once, stored in the background).
   * @param update Fields to change.
   */
  saveWorkspace(update: Partial<Workspace>): void;
  /** Things to do with takes of a shot. Each starts work in the background; the state follows when it changes. */
  actions: ShotActions;
  /** How this person makes shots, and what making one costs. */
  making: MakingSettings;
}

/** How shots are made: straight to the final, or a draft first; and what a typical shot costs. */
export interface MakingSettings {
  /** True when this person works with drafts first; false (the default) hides drafts entirely. */
  useDrafts: boolean;
  /**
   * Switches between the two ways of working (remembered for this project on this computer).
   * @param on Work with drafts first.
   */
  setUseDrafts(on: boolean): void;
  /** What one typical shot costs at each quality, where the provider can make it. */
  estimates: Partial<Record<Quality, Estimate>>;
  /** False in practice mode, where the mock provider's times mean nothing. */
  showTimes: boolean;
}

/** What a person can do with shots and their takes. Each starts work in the background. */
export interface ShotActions {
  /**
   * Starts making shots.
   * @param shotIds The shots.
   * @param quality `draft` or `final`.
   * @param onlyMissing Skip shots that already have a take at that quality (for "make the whole scene").
   */
  make(shotIds: string[], quality: Quality, onlyMissing?: boolean): void;
  /**
   * Accepts a finished take.
   * @param jobId Id of the take.
   * @param replace Let it take the place of the shot's accepted take at the same quality.
   */
  accept(jobId: string, replace?: boolean): void;
  /**
   * Rejects a take and starts another attempt.
   * @param jobId Id of the take.
   */
  another(jobId: string): void;
  /**
   * Puts a failed take back in the queue.
   * @param jobId Id of the take.
   */
  retry(jobId: string): void;
  /**
   * Stops a take that is waiting or being made, or puts a failed one aside.
   * @param jobId Id of the take.
   */
  stop(jobId: string): void;
  /**
   * Deletes a take of any kind with its files.
   * @param jobId The take.
   * @param ask When set, the question to confirm first (for accepted work and the picture in use).
   */
  remove(jobId: string, ask?: string): void;
  /**
   * Makes a reference picture of a character, place or prop.
   * @param entityId The entity.
   */
  look(entityId: string): void;
  /**
   * Makes a finished picture the look of its entity.
   * @param jobId The picture take.
   */
  useLook(jobId: string): void;
  /**
   * Stops using a picture as its entity's look; the picture stays.
   * @param jobId The picture take.
   */
  dropLook(jobId: string): void;
  /**
   * Describes the voice a character should have, in words.
   * @param entityId The character.
   * @param text The description.
   */
  describeVoice(entityId: string, text: string): void;
  /**
   * Makes a sample of a character's described voice.
   * @param entityId The character.
   */
  voiceSample(entityId: string): void;
  /**
   * Has the character speak in a voice sample.
   * @param jobId The sample take.
   */
  useVoice(jobId: string): void;
  /**
   * Stops using a voice sample.
   * @param jobId The sample take.
   */
  dropVoice(jobId: string): void;
  /**
   * Makes a screen test: a few seconds of video drawn from an entity's chosen picture.
   * @param entityId The character, place or prop.
   * @param text What happens in it (blank for the usual).
   */
  screenTest(entityId: string, text: string): void;
  /**
   * Keeps a screen test in the reel, or stops keeping it.
   * @param jobId The screen test.
   * @param keep Keep it.
   */
  keep(jobId: string, keep: boolean): void;
  /**
   * Makes more views of an entity from its main picture.
   * @param entityId The entity.
   */
  angles(entityId: string): void;
  /**
   * Makes a picture the main one its entity is drawn from.
   * @param jobId The picture take.
   */
  mainLook(jobId: string): void;
  /**
   * Renames an entity; the old name stays as an alias.
   * @param entityId The entity.
   * @param name The new name.
   */
  rename(entityId: string, name: string): void;
  /**
   * Deletes an entity with everything made of it.
   * @param entityId The entity.
   */
  deleteStar(entityId: string): void;
  /**
   * Merges another entity into one.
   * @param entityId The one kept.
   * @param otherId The one merged into it.
   */
  merge(entityId: string, otherId: string): void;
  /**
   * Asks for a file and brings it in as a picture or a voice recording.
   * @param entityId The entity.
   * @param use What the file is for.
   * @param text For a recording: the words said in it.
   */
  importFile(entityId: string, use: 'picture' | 'voice', text?: string, version?: string): void;
  /**
   * Adds a costume or time of day.
   * @param entityId The character or place.
   * @param version Its name.
   * @param text What is different about it.
   */
  addVersion(entityId: string, version: string, text: string): void;
  /**
   * Changes what is different about a costume or time of day.
   * @param entityId The character or place.
   * @param version Its name.
   * @param text The new description.
   */
  describeVersion(entityId: string, version: string, text: string): void;
  /**
   * Deletes a costume or time of day with its pictures.
   * @param entityId The character or place.
   * @param version Its name.
   */
  deleteVersion(entityId: string, version: string): void;
  /**
   * Draws a picture of a costume or time of day from the main picture.
   * @param entityId The character or place.
   * @param version Its name.
   */
  versionPicture(entityId: string, version: string): void;
  /**
   * Describes how a character, place or prop looks.
   * @param entityId The entity.
   * @param text The description.
   */
  describe(entityId: string, text: string): void;
  /**
   * Chooses the voice a character speaks with.
   * @param entityId The character.
   * @param voiceId A voice from the state's list.
   */
  voice(entityId: string, voiceId: string): void;
  /**
   * Reads spoken lines aloud.
   * @param shotIds The shots (those that are not lines are skipped).
   * @param again Read them anew even if a reading exists.
   */
  speech(shotIds: string[], again?: boolean): void;
  /**
   * Makes a scene's music from its music note.
   * @param sceneId The scene.
   */
  music(sceneId: string): void;
}

/**
 * Keeps the screenplay and the project state in step: edits show at once and are saved shortly after typing stops.
 * @param initial State loaded when the app started.
 */
export function useStudio(initial: StudioState): Studio {
  const [state, setState] = useState(initial);
  const [text, setText] = useState(initial.scriptText);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [error, setError] = useState<string | null>(null);
  const [workspace, setWorkspace] = useState(initial.workspace);
  const latest = useRef(initial.scriptText);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  /** Takes the cast and scenes from a confirmed state; the text stays whatever the user has typed. */
  const adopt = useCallback((next: StudioState) => {
    setState((current) => ({
      ...current,
      entities: next.entities,
      scenes: next.scenes,
      clips: next.clips,
      takes: next.takes,
      estimates: next.estimates,
      media: next.media,
      castVoices: next.castVoices,
    }));
  }, []);

  const save = useCallback(async () => {
    timer.current = undefined;
    const sent = latest.current;
    try {
      adopt(await window.tapestry.saveScript(initial.scriptPath, sent));
      setSaveStatus(latest.current === sent ? 'saved' : 'saving');
    } catch (cause) {
      setSaveStatus('failed');
      setError(`Your changes could not be saved: ${plainError(cause)}`);
    }
  }, [adopt, initial.scriptPath]);

  const edit = useCallback(
    (next: string) => {
      latest.current = next;
      setText(next);
      setSaveStatus('saving');
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void save(), SAVE_DELAY_MS);
    },
    [save],
  );

  const addEntity = useCallback(
    async (input: NewEntityInput) => {
      try {
        setError(null);
        adopt(await window.tapestry.createEntity(input));
      } catch (cause) {
        setError(plainError(cause));
      }
    },
    [adopt],
  );

  /** Runs a take action, shows what it returns, and reports a refusal in plain words. */
  const act = useCallback(
    (action: TakeAction) => {
      setError(null);
      window.tapestry.act(action).then(adopt, (cause: unknown) => setError(plainError(cause)));
    },
    [adopt],
  );

  const actions: ShotActions = {
    make: (shotIds, quality, onlyMissing) =>
      act({ kind: 'make', shotIds, quality, ...(onlyMissing && { onlyMissing }) }),
    accept: (jobId, replace) => act({ kind: 'accept', jobId, ...(replace && { replace }) }),
    another: (jobId) => act({ kind: 'another', jobId }),
    retry: (jobId) => act({ kind: 'retry', jobId }),
    stop: (jobId) => act({ kind: 'stop', jobId }),
    remove: (jobId, ask) => {
      if (ask === undefined || window.confirm(ask)) act({ kind: 'delete', jobId });
    },
    look: (entityId) => act({ kind: 'look', entityId }),
    useLook: (jobId) => act({ kind: 'use-look', jobId }),
    dropLook: (jobId) => act({ kind: 'drop-look', jobId }),
    describeVoice: (entityId, text) => act({ kind: 'describe-voice', entityId, text }),
    voiceSample: (entityId) => act({ kind: 'voice-sample', entityId }),
    useVoice: (jobId) => act({ kind: 'use-voice', jobId }),
    dropVoice: (jobId) => act({ kind: 'drop-voice', jobId }),
    describe: (entityId, text) => act({ kind: 'describe', entityId, text }),
    screenTest: (entityId, text) => act({ kind: 'screen-test', entityId, text }),
    keep: (jobId, keep) => act({ kind: 'keep', jobId, keep }),
    angles: (entityId) => act({ kind: 'angles', entityId }),
    mainLook: (jobId) => act({ kind: 'main-look', jobId }),
    rename: (entityId, name) => act({ kind: 'rename', entityId, name }),
    deleteStar: (entityId) => act({ kind: 'delete-star', entityId }),
    merge: (entityId, otherId) => act({ kind: 'merge', entityId, otherId }),
    addVersion: (entityId, version, text) => act({ kind: 'add-version', entityId, version, text }),
    describeVersion: (entityId, version, text) =>
      act({ kind: 'describe-version', entityId, version, text }),
    deleteVersion: (entityId, version) => act({ kind: 'delete-version', entityId, version }),
    versionPicture: (entityId, version) => act({ kind: 'version-picture', entityId, version }),
    importFile: (entityId, use, text, version) => {
      setError(null);
      window.tapestry.importFile(entityId, use, text, version).then(
        (next) => next && adopt(next),
        (cause: unknown) => setError(plainError(cause)),
      );
    },
    voice: (entityId, voiceId) => act({ kind: 'voice', entityId, voiceId }),
    speech: (shotIds, again) => act({ kind: 'speech', shotIds, ...(again && { again }) }),
    music: (sceneId) => act({ kind: 'music', sceneId }),
  };

  // Background work (a take finishing) changes the project without the interface asking.
  useEffect(
    () =>
      window.tapestry.onChange(() => {
        window.tapestry.getState().then(adopt, () => undefined);
      }),
    [adopt],
  );

  const saveWorkspace = useCallback((update: Partial<Workspace>) => {
    setWorkspace((current) => ({ ...current, ...update }));
    window.tapestry.saveWorkspace(update).catch(() => undefined);
  }, []);

  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
        void window.tapestry.saveScript(initial.scriptPath, latest.current);
      }
    },
    [initial.scriptPath],
  );

  const making: MakingSettings = {
    useDrafts: workspace.useDrafts === true,
    setUseDrafts: (on) => saveWorkspace({ useDrafts: on }),
    estimates: state.estimates,
    showTimes: !state.practice,
  };

  return {
    state,
    text,
    saveStatus,
    error,
    clearError: () => setError(null),
    edit,
    addEntity,
    workspace,
    saveWorkspace,
    actions,
    making,
  };
}
