import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { GenerationRequest } from '@tapestry/core';
import type { SavedInput, Step } from './runner';
import { safePrompt } from './shared';
import type { MacLayout } from './shared';

/** The most reference pictures the keyframe is drawn from (the video limits allow three). */
const MAX_PICTURES = 3;

/** The first frame of a shot, drawn from the cast's pictures, and the step that draws it. */
export interface Keyframe {
  step: Step;
  /** Where the picture will be. */
  file: string;
}

/**
 * Plans the keyframe of a shot: FLUX.2 klein (mflux's edit command) draws the shot's first frame from the reference
 * pictures of the people, place and props in it, so LTX, which cannot take identity references itself, starts the video
 * from a frame where they look like their pictures. LTX keeps the start frame's look for the rest of the short clip.
 *
 * UNVERIFIED (2026-12-13): `mflux-generate-flux2-edit` and its `--image-paths` flag are taken from mflux's README on
 * main, not tested with the installed mflux 0.24.0; quality of identity through the keyframe is untested. When the
 * command is missing, shots are made from text alone and say so.
 * @param layout Where things are.
 * @param request The shot request (prompt, seed, labelled references).
 * @param inputs The reference files saved for the job.
 * @param jobDir Folder of the job.
 * @param size Frame size of the video.
 * @returns The keyframe; or, when the request has pictures that cannot be used, a note saying why.
 */
export function planKeyframe(
  layout: MacLayout,
  request: GenerationRequest,
  inputs: readonly SavedInput[],
  jobDir: string,
  size: { width: number; height: number },
): Keyframe | { note?: string } {
  const pictures = inputs.filter((input) => input.mediaType === 'image').slice(0, MAX_PICTURES);
  if (pictures.length === 0) return {};
  const cli = join(layout.models, 'mflux', '.venv', 'bin', 'mflux-generate-flux2-edit');
  if (!existsSync(cli)) {
    return {
      note: 'The keyframe tool (mflux-generate-flux2-edit) is not installed: made from the text alone',
    };
  }
  const labels = pictures
    .map((picture, i) => {
      const label = request.references.find((ref) => ref.path === picture.path)?.label;
      return label ? `Picture ${i + 1} shows ${label}.` : '';
    })
    .filter(Boolean)
    .join(' ');
  const file = join(jobDir, 'keyframe.png');
  return {
    file,
    step: {
      command: cli,
      args: [
        '--model',
        'flux2-klein-4b',
        '--quantize',
        '4',
        '--image-paths',
        ...pictures.map((picture) => picture.file),
        '--prompt',
        safePrompt(
          `The first frame of a film shot, photorealistic film still. ${labels} Keep each person's face, hair and clothes exactly as in their picture. The shot: ${request.prompt}`,
        ),
        '--width',
        String(size.width),
        '--height',
        String(size.height),
        '--steps',
        '4',
        '--seed',
        String(request.seed ?? 1),
        '--output',
        file,
      ],
    },
  };
}
