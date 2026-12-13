import type { Entity, GenerationRequest, Scene, Shot } from '@tapestry/core';

/** A voice a character can speak with: the speech model's id and how it is shown. */
export interface VoiceOption {
  id: string;
  label: string;
}

/**
 * The Kokoro voices offered for characters (Kokoro 82M on the Mac; the mock ignores them). Ids are Kokoro's: the first
 * letter is the accent (a American, b British), the second the voice (f female, m male).
 */
export const VOICES: readonly VoiceOption[] = [
  { id: 'af_heart', label: 'Heart · warm woman, American' },
  { id: 'af_bella', label: 'Bella · bright woman, American' },
  { id: 'af_sarah', label: 'Sarah · calm woman, American' },
  { id: 'bf_emma', label: 'Emma · woman, British' },
  { id: 'bf_isabella', label: 'Isabella · woman, British' },
  { id: 'am_michael', label: 'Michael · man, American' },
  { id: 'am_adam', label: 'Adam · deep man, American' },
  { id: 'am_fenrir', label: 'Fenrir · rough man, American' },
  { id: 'bm_george', label: 'George · older man, British' },
  { id: 'bm_lewis', label: 'Lewis · man, British' },
];

/**
 * A stable small number from a text, so a character without a chosen voice always gets the same one.
 * @param text Any text.
 */
function stableIndex(text: string): number {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash;
}

/** The voice a character speaks with. */
export interface CastVoice {
  /** The built-in voice's id, or the voice entity's id for a voice made from a description. */
  id: string;
  /** False while the voice is a stable pick the person has not chosen. */
  chosen: boolean;
  /** For a voice made from a description: the sample every line copies, and its exact words. */
  sample?: { path: string; text: string };
}

/**
 * The voice a character speaks with: a sample made from a description and chosen for it, else the built-in voice
 * chosen for it, else a stable pick from {@link VOICES} by its name.
 * @param character The speaker, if the script's speaker is in the cast.
 * @param entities The whole cast, to find the character's voice entity.
 */
export function voiceOf(character: Entity | undefined, entities: readonly Entity[]): CastVoice {
  if (character?.kind === 'character' && character.voiceId) {
    const voice = entities.find((e) => e.id === character.voiceId);
    if (voice?.kind === 'voice') {
      const path = voice.canonicalSheet.find((p) =>
        voice.references.some((ref) => ref.path === p && ref.mediaType === 'audio'),
      );
      if (path && voice.sampleText) {
        return { id: voice.id, chosen: true, sample: { path, text: voice.sampleText } };
      }
      if (voice.providerVoice) return { id: voice.providerVoice.voiceId, chosen: true };
    }
  }
  const pick = VOICES[stableIndex(character?.name ?? '') % VOICES.length] as VoiceOption;
  return { id: pick.id, chosen: false };
}

/**
 * Describes an entity for a picture of it: its appearance (characters) or description, else just its name.
 * @param entity The entity.
 */
export function lookText(entity: Entity): string {
  const detail =
    entity.kind === 'character' && entity.appearance.trim()
      ? entity.appearance.trim()
      : entity.description.trim();
  return detail ? `${entity.name}, ${detail}` : entity.name;
}

/**
 * The request for a reference picture of a character, place or prop: the picture every shot with it is drawn from.
 * Characters are shown alone, face and body visible, on a plain background; places as an establishing view without
 * people; props on a neutral background. These framings make good references for the keyframe of a shot.
 * @param entity The entity.
 * @param providerId Provider that will make it.
 * @param seed Seed for the picture.
 */
export function composeLook(entity: Entity, providerId: string, seed: number): GenerationRequest {
  const what = lookText(entity);
  const framing =
    entity.kind === 'character'
      ? `Film character reference: ${what}. One person alone, three-quarter view, head to knees, face clearly visible, plain light grey studio background, soft even light, photorealistic film still.`
      : entity.kind === 'location'
        ? `Establishing shot of a film location: ${what}. No people. Wide angle, natural light, photorealistic film still.`
        : `Film prop reference: ${what}. The object alone on a plain light grey background, soft even light, photorealistic.`;
  const wide = entity.kind === 'location';
  return {
    capability: 'image',
    provider: { providerId },
    prompt: framing,
    references: [],
    audioInputs: [],
    width: wide ? 1344 : 1024,
    height: wide ? 768 : 1024,
    seed,
    extras: {},
  };
}

/**
 * The request for the spoken line of a shot, in its speaker's voice. Only shots that are a spoken line have one.
 * @param shot The shot.
 * @param entities The cast, to find the speaker and their voice.
 * @param providerId Provider that will make it.
 * @param seed Seed for the reading.
 * @returns The request, or undefined when the shot is not a spoken line.
 */
export function composeSpeech(
  shot: Shot,
  entities: readonly Entity[],
  providerId: string,
  seed: number,
): GenerationRequest | undefined {
  const line = shot.dialogue[0];
  const text = line?.text.trim();
  if (!line || !text) return undefined;
  const speaker = entities.find((e) => e.id === line.speakerId);
  const voice = voiceOf(speaker, entities);
  // A voice made from a description is copied from its sample; the copying model needs the sample's words.
  return {
    capability: 'speech',
    provider: { providerId },
    prompt: text,
    references: [],
    audioInputs: voice.sample ? [voice.sample.path] : [],
    seed,
    extras: { mac: voice.sample ? { sampleText: voice.sample.text } : { voice: voice.id } },
  };
}

/** Shortest and longest piece of scene music, in seconds. */
const MUSIC_SECONDS = { min: 10, max: 240 };

/**
 * The request for a scene's music, as long as the scene's shots together. Only scenes with a `[[music: ...]]` note
 * have one.
 * @param scene The scene.
 * @param providerId Provider that will make it.
 * @param seed Seed for the piece.
 * @returns The request, or undefined when the scene has no music note.
 */
export function composeMusic(
  scene: Scene,
  providerId: string,
  seed: number,
): GenerationRequest | undefined {
  if (!scene.music) return undefined;
  const seconds = scene.shots.reduce((sum, shot) => sum + shot.durationSeconds, 0);
  return {
    capability: 'music',
    provider: { providerId },
    prompt: `Film score, instrumental, no vocals: ${scene.music}`,
    references: [],
    audioInputs: [],
    durationSeconds: Math.round(Math.min(MUSIC_SECONDS.max, Math.max(MUSIC_SECONDS.min, seconds))),
    seed,
    extras: {},
  };
}
