import type { Entity, Scene } from '@tapestry/core';
import type { CastVoice } from '@tapestry/service';

/** A scene a character, place or prop appears in. */
export interface Appearance {
  sceneId: string;
  /** Scene number, from 1. */
  number: number;
  heading: string;
  /** How many of the scene's shots show it or give it a line. */
  shots: number;
}

/**
 * The scenes an entity appears in, in script order: those that name it or are set in it.
 * @param entity The character, place or prop.
 * @param scenes The scenes of the script.
 */
export function appearancesOf(entity: Entity, scenes: readonly Scene[]): Appearance[] {
  return scenes
    .filter((scene) => scene.locationId === entity.id || scene.entityIds.includes(entity.id))
    .map((scene) => ({
      sceneId: scene.id,
      number: scene.number,
      heading: scene.heading,
      shots: scene.shots.filter(
        (shot) =>
          shot.referenceEntityIds.includes(entity.id) ||
          shot.dialogue.some((line) => line.speakerId === entity.id),
      ).length,
    }));
}

/** One thing an entity needs before the film, and whether it has it. */
export interface Need {
  done: boolean;
  /** What it is, in words: "A picture to be drawn from". */
  words: string;
}

/**
 * What an entity needs before it goes into shots: a chosen picture, and for characters a voice someone chose.
 * @param entity The character, place or prop.
 * @param hasLook Whether a picture is chosen.
 * @param voice The character's voice, if it is a character.
 */
export function needsOf(entity: Entity, hasLook: boolean, voice: CastVoice | undefined): Need[] {
  const needs: Need[] = [
    {
      done: hasLook,
      words: hasLook
        ? 'A picture it is drawn from in every shot'
        : 'No picture chosen: it will look different in every shot',
    },
  ];
  if (entity.kind === 'character') {
    needs.push({
      done: voice?.chosen === true,
      words: voice?.sample
        ? 'Their own voice'
        : voice?.chosen
          ? 'A built-in voice'
          : 'No voice chosen: a built-in one is picked for them',
    });
  }
  return needs;
}

/**
 * Whether an entity matches a search: by name, alias or description, ignoring case.
 * @param entity The entity.
 * @param query What was typed; blank matches everything.
 */
export function matches(entity: Entity, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const text = [
    entity.name,
    ...entity.aliases,
    entity.description,
    entity.kind === 'character' ? entity.appearance : '',
  ];
  return text.some((t) => t.toLowerCase().includes(q));
}

/**
 * What happens in a screen test when nothing is written, by kind: shown as the hint. The service holds the same words
 * (`SCREEN_TEST_ACTIONS`); a test keeps them equal, because the renderer does not load the service's code.
 */
export const USUAL_SCREEN_TEST: Record<string, string> = {
  character:
    'They look into the camera, then turn their head slowly to look out of frame, and back. Calm, natural expression.',
  location: 'The camera glides slowly through the place.',
  prop: 'The object turns slowly on a plain background.',
};
