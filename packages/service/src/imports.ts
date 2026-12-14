import { versionNamed } from '@tapestry/core';
import type { GenerationRequest } from '@tapestry/core';
import { IMPORT_PROVIDER_ID } from '@tapestry/queue';
import type { ActionContext } from './shot-actions';

/** Files a person can bring in, by extension: what they are. */
export const IMPORTABLE = {
  picture: ['png', 'jpg', 'jpeg', 'webp'],
  voice: ['wav', 'mp3', 'flac'],
} as const;

/** The largest file that can be brought in (a long recording or a large photo), in bytes. */
export const MAX_IMPORT_BYTES = 50 * 1024 * 1024;

/** A file the person brings in for a character, place or prop. */
export interface ImportInput {
  entityId: string;
  /** A picture to draw it from, or a recording of a character's voice. */
  use: 'picture' | 'voice';
  /** The file's name, for its extension and the record of where it came from. */
  fileName: string;
  bytes: Uint8Array;
  /** For a recording: the exact words said in it, which copying a voice needs. */
  text?: string;
  /** For a picture: the costume or time of day it shows; absent for the usual look. */
  version?: string;
}

/**
 * Brings in a person's own file: a photo becomes a picture of the entity and a recording a voice sample of the
 * character, listed with what the models made and chosen, kept and deleted the same way. Nothing is used until the
 * person chooses it.
 * @param context What the actions need.
 * @param input The file and what it is for.
 * @throws {Error} When the entity is gone, the file is of the wrong kind or too large, or a recording has no words.
 */
export async function importMedia(context: ActionContext, input: ImportInput): Promise<void> {
  const entity = context.data.entities.find((e) => e.id === input.entityId);
  if (!entity) throw new Error('That character, place or prop does not exist any more');
  const extension = input.fileName.split('.').pop()?.toLowerCase() ?? '';
  const allowed: readonly string[] = IMPORTABLE[input.use];
  if (!allowed.includes(extension)) {
    throw new Error(`Choose a ${allowed.join(', ')} file`);
  }
  if (input.bytes.length > MAX_IMPORT_BYTES) throw new Error('That file is larger than 50 MB');
  const text = input.text?.trim() ?? '';
  if (input.use === 'voice' && entity.kind !== 'character')
    throw new Error('Only characters have a voice');
  if (input.use === 'voice' && !text)
    throw new Error('Write the words said in the recording: copying a voice needs them');
  const version = input.use === 'picture' ? input.version : undefined;
  if (version !== undefined && !versionNamed(entity, version))
    throw new Error(`${entity.name} has no "${version}" any more`);
  const request: GenerationRequest = {
    ...(version !== undefined && { variant: version }),
    capability: input.use === 'picture' ? 'image' : 'speech',
    provider: { providerId: IMPORT_PROVIDER_ID },
    prompt: input.use === 'picture' ? `Your picture of ${entity.name}` : text,
    references: [],
    audioInputs: [],
    extras: {},
  };
  await context.production.queue.import(
    request,
    {
      mediaType: input.use === 'picture' ? 'image' : 'audio',
      fileName: `${input.use === 'picture' ? 'picture' : 'recording'}.${extension}`,
      bytes: input.bytes,
    },
    entity.id,
  );
}
