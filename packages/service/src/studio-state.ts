import type { Entity, Estimate, Quality, Scene, Workspace } from '@tapestry/core';
import type { ProviderRegistry } from '@tapestry/providers';
import type { QueueOptions } from '@tapestry/queue';
import type { CastVoice, VoiceOption } from './compose-media';
import type { MediaTake, SceneClip, ShotTake } from './footage';

/** What the Write section shows: the screenplay, who is in the cast, and the scenes derived from the text. */
export interface StudioState {
  projectName: string;
  /** Project-relative path of the screenplay being edited. */
  scriptPath: string;
  scriptText: string;
  entities: Entity[];
  scenes: Scene[];
  /** Videos made for the shots of the scenes (none until something has been made). */
  clips: SceneClip[];
  /** Every attempt at every shot, including those still being made, so the interface can show progress and choices. */
  takes: ShotTake[];
  /** Where the user was working last: the scene, the cursor and which acts are folded. */
  workspace: Workspace;
  /** True while only the mock provider makes things: everything made is a sample, not the film. */
  practice: boolean;
  /** What making one typical shot costs at each quality; absent when the provider cannot make that quality. */
  estimates: Partial<Record<Quality, Estimate>>;
  /** Looks of the cast, spoken lines and scene music, made or being made. */
  media: MediaTake[];
  /** Voices a character can be given. */
  voices: readonly VoiceOption[];
  /** The voice each character speaks with (chosen, or picked for it until one is chosen), by character id. */
  castVoices: Record<string, CastVoice>;
}

/** Options for creating a project that does not exist yet. */
export interface OpenOptions {
  /** Name of the new project. */
  name?: string;
  /** Text of the first screenplay. */
  screenplay?: string;
  /** Providers the project can use. Default: only the mock provider, which makes placeholder media (practice mode). */
  registry?: ProviderRegistry;
  /** Provider that "make this shot" uses. Default: `mock`. */
  providerId?: string;
  /** Model name to ask that provider for, when it offers more than one. */
  model?: string;
  /** Queue settings, for example a faster clock in tests. */
  queue?: Partial<QueueOptions>;
  /** Random numbers in [0, 1) for seeds; tests inject a fixed one. */
  random?: () => number;
}
