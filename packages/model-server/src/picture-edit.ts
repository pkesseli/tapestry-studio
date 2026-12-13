import { join } from 'node:path';
import type { Plan, PlanContext, Runner } from './runner';
import { missing, safePrompt } from './shared';
import type { MacLayout } from './shared';

/**
 * FLUX.2 klein pictures drawn from other pictures (mflux's edit command): a new view of a character, place or prop
 * made from its main picture, so it stays the same person or thing (the Library's "Make angles"). Picture requests
 * without references go to the plain FLUX.2 runner.
 *
 * UNVERIFIED (2026-12-13): the same `mflux-generate-flux2-edit` command and flags as the keyframe (`keyframe.ts`),
 * taken from mflux's README, not yet run on the Mac.
 * @param layout Where things are.
 */
export function fluxEditRunner(layout: MacLayout): Runner {
  const cli = join(layout.models, 'mflux', '.venv', 'bin', 'mflux-generate-flux2-edit');
  return {
    id: 'flux2-klein-edit',
    capability: 'image',
    matches: (request) => request.references.some((ref) => ref.mediaType === 'image'),
    unavailable: () => missing([cli]),
    plan({ request, jobDir, inputs }: PlanContext): Plan {
      const outputFile = join(jobDir, 'image.png');
      const pictures = inputs.filter((input) => input.mediaType === 'image').slice(0, 3);
      return {
        steps: [
          {
            command: cli,
            args: [
              '--model',
              'flux2-klein-4b',
              '--quantize',
              '4',
              '--image-paths',
              ...pictures.map((picture) => picture.file),
              '--prompt',
              safePrompt(request.prompt),
              '--width',
              String(request.width ?? 1024),
              '--height',
              String(request.height ?? 1024),
              '--steps',
              '4',
              '--seed',
              String(request.seed ?? 1),
              '--output',
              outputFile,
            ],
          },
        ],
        outputFile,
        mediaType: 'image',
        model: 'flux2-klein-4b-q4-edit',
        timeoutSeconds: 600,
      };
    },
  };
}
