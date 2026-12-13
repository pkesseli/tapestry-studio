import { createEntity } from '@tapestry/core';
import type { Entity, GenerationRequest, Id, Job, Voice } from '@tapestry/core';
import type { ActionContext } from './shot-actions';

/**
 * What a voice sample says. Fixed words: a model that copies a voice from a sample needs the exact transcript, and
 * a mix of a question, a calm and a firmer sentence shows how the voice sounds in different moods.
 */
export const SAMPLE_TEXT =
  "I've been waiting here since dawn. Is anyone there? Fine. Then I will go on alone.";

/** The longest description of a voice. */
export const MAX_VOICE_TEXT = 1000;

/**
 * Finds a character.
 * @param context What the actions need.
 * @param characterId Its id.
 * @throws {Error} When it does not exist or is not a character.
 */
function requireCharacter(
  context: ActionContext,
  characterId: string,
): Extract<Entity, { kind: 'character' }> {
  const character = context.data.entities.find((e) => e.id === characterId);
  if (character?.kind !== 'character') throw new Error('Only characters have a voice');
  return character;
}

/**
 * A character's voice entity, created (and linked to the character) when it has none yet.
 * @param context What the actions need.
 * @param character The character.
 */
function voiceEntity(
  context: ActionContext,
  character: Extract<Entity, { kind: 'character' }>,
): Voice {
  const existing = context.data.entities.find((e) => e.id === character.voiceId);
  if (existing?.kind === 'voice') return existing;
  const voice = createEntity({ kind: 'voice', name: `${character.name}'s voice` }) as Voice;
  context.replaceEntity(voice);
  context.replaceEntity({ ...character, voiceId: voice.id as Id<'voc'> });
  return voice;
}

/**
 * Takes accepted voice samples of a character out of use (their files stay).
 * @param context What the actions need.
 * @param characterId The character.
 * @param except A sample to leave alone.
 */
async function unacceptSamples(
  context: ActionContext,
  characterId: string,
  except?: string,
): Promise<void> {
  const accepted = context.production
    .jobs()
    .filter(
      (j) =>
        j.targetId === characterId &&
        j.request.capability === 'speech' &&
        j.state === 'accepted' &&
        j.id !== except,
    );
  for (const job of accepted) await context.production.unaccept(job.id);
}

/**
 * Chooses a built-in voice for a character. A voice made from a description stops being used (its samples stay).
 * @param context What the actions need.
 * @param characterId The character.
 * @param voiceId The built-in voice's id.
 */
export async function chooseVoice(
  context: ActionContext,
  characterId: string,
  voiceId: string,
): Promise<void> {
  const character = requireCharacter(context, characterId);
  const voice = voiceEntity(context, character);
  await unacceptSamples(context, character.id);
  const { sampleText: _sample, ...rest } = voice;
  context.replaceEntity({
    ...rest,
    canonicalSheet: [],
    providerVoice: { providerId: 'kokoro', voiceId },
  });
}

/**
 * Describes the voice a character should have, in words; samples are made from it.
 * @param context What the actions need.
 * @param characterId The character.
 * @param text For example "hoarse, low and slow; an old sailor from the north".
 */
export function describeVoice(context: ActionContext, characterId: string, text: string): void {
  const voice = voiceEntity(context, requireCharacter(context, characterId));
  context.replaceEntity({ ...voice, style: text.trim() });
}

/**
 * The request for a voice sample: {@link SAMPLE_TEXT} spoken in a voice made from a description.
 * @param description The voice in words.
 * @param providerId Provider that will make it.
 * @param seed Seed for the sample.
 */
export function composeVoiceSample(
  description: string,
  providerId: string,
  seed: number,
): GenerationRequest {
  return {
    capability: 'speech',
    provider: { providerId },
    prompt: SAMPLE_TEXT,
    references: [],
    audioInputs: [],
    seed,
    extras: { mac: { voiceDesign: description } },
  };
}

/**
 * Makes a sample of the voice a character is described to have.
 * @param context What the actions need.
 * @param characterId The character.
 * @throws {Error} When the voice has not been described.
 */
export async function startVoiceSample(context: ActionContext, characterId: string): Promise<void> {
  const character = requireCharacter(context, characterId);
  const voice = context.data.entities.find((e) => e.id === character.voiceId);
  const description = voice?.kind === 'voice' ? voice.style.trim() : '';
  if (!description) throw new Error(`Describe ${character.name}'s voice first`);
  const request = composeVoiceSample(description, context.providerId, context.newSeed());
  await context.production.start(request, context.manifest(context.providerId), {
    targetId: character.id,
  });
}

/**
 * The finished voice sample of a job, with the character it belongs to.
 * @param context What the actions need.
 * @param jobId The sample's job.
 * @throws {Error} When it is not a voice sample.
 */
function requireSample(context: ActionContext, jobId: string): Job {
  const job = context.production.queue.get(jobId as Id<'job'>);
  if (!job || job.request.capability !== 'speech' || !job.targetId?.startsWith('chr_')) {
    throw new Error('That voice sample does not exist any more');
  }
  return job;
}

/**
 * Makes a sample the character's voice: every line is then spoken in a copy of it. The sample is accepted (kept as it
 * is); a built-in voice and other samples stop being used.
 * @param context What the actions need.
 * @param jobId The sample's job.
 */
export async function useVoiceSample(context: ActionContext, jobId: string): Promise<void> {
  const job = requireSample(context, jobId);
  const character = requireCharacter(context, job.targetId as string);
  const [artifact] = await context.production.artifactsOf([job]);
  const file = artifact?.files.find((f) => f.mediaType === 'audio');
  if (!file) throw new Error('That voice sample has no sound yet');
  await unacceptSamples(context, character.id, job.id);
  if (job.state !== 'accepted') await context.production.accept(job.id);
  const voice = voiceEntity(context, character);
  const { providerVoice: _builtIn, ...rest } = voice;
  context.replaceEntity({
    ...rest,
    references: [
      ...voice.references.filter((ref) => ref.path !== file.path),
      { path: file.path, mediaType: 'audio', role: 'voice-sample' },
    ],
    canonicalSheet: [file.path],
    sampleText: job.request.prompt,
  });
}

/**
 * Takes a voice sample out of use, or out of its voice entity altogether before it is deleted.
 * @param context What the actions need.
 * @param job The sample's job.
 */
export async function forgetVoiceSample(context: ActionContext, job: Job): Promise<void> {
  const character = context.data.entities.find((e) => e.id === job.targetId);
  if (character?.kind !== 'character') return;
  const voice = context.data.entities.find((e) => e.id === character.voiceId);
  if (voice?.kind !== 'voice') return;
  const paths = new Set(
    (await context.production.artifactsOf([job])).flatMap((a) => a.files.map((f) => f.path)),
  );
  if (!voice.references.some((ref) => paths.has(ref.path))) return;
  const inUse = voice.canonicalSheet.some((path) => paths.has(path));
  const { sampleText: _sample, ...rest } = voice;
  context.replaceEntity({
    ...(inUse ? rest : voice),
    references: voice.references.filter((ref) => !paths.has(ref.path)),
    canonicalSheet: voice.canonicalSheet.filter((path) => !paths.has(path)),
  });
}

/**
 * Stops using a voice sample; the character speaks in a built-in voice again until another sample is chosen.
 * @param context What the actions need.
 * @param jobId The sample's job.
 */
export async function dropVoiceSample(context: ActionContext, jobId: string): Promise<void> {
  const job = requireSample(context, jobId);
  await forgetVoiceSample(context, job);
  if (job.state === 'accepted') await context.production.unaccept(job.id);
}
