import { join } from 'node:path';
import type { GenerationRequest } from '@tapestry/core';
import { h3Runner } from './h3';
import type { Plan, PlanContext, Runner } from './runner';
import { FPS, frameCount, missing, safePrompt } from './shared';
import type { MacLayout } from './shared';

/** Whether a request wants the LTX family (the default for video). */
const wantsLtx = (request: GenerationRequest): boolean =>
  !request.provider.model || request.provider.model.startsWith('ltx');

/**
 * LTX 2.3 distilled int4 through ltx-2-mlx. A draft runs only the first, half-resolution stage (about 70 s); a final is
 * the full two-stage render (about 170 s) with the same prompt and seed, so it starts from the same first stage.
 * @param layout Where things are.
 */
export function ltxRunners(layout: MacLayout): Runner[] {
  const home = join(layout.models, 'ltx-2-mlx');
  const python = join(home, '.venv', 'bin', 'python');
  const cli = join(home, '.venv', 'bin', 'ltx-2-mlx');
  const weights = join(home, 'models', 'ltx-2.3-mlx-q4');
  const script = join(layout.repo, 'spikes', 'mac', 'scripts', 'ltx_stage.py');
  /** Shared settings of both tiers. */
  const shape = (request: GenerationRequest) => ({
    width: String(request.width ?? 832),
    height: String(request.height ?? 480),
    frames: String(frameCount(request.durationSeconds ?? 4, 8, 1)),
    seed: String(request.seed ?? 1),
    prompt: safePrompt(request.prompt),
  });
  /** The note about references, which LTX cannot use. */
  const notes = (request: GenerationRequest): string[] =>
    request.references.length > 0
      ? ['LTX ignores reference pictures: characters may look different from shot to shot']
      : [];
  const draft: Runner = {
    id: 'ltx-draft',
    capability: 'video',
    matches: (request) => wantsLtx(request) && request.quality === 'draft',
    unavailable: () => missing([python, weights, script]),
    plan({ request, jobDir }: PlanContext): Plan {
      const s = shape(request);
      const outputFile = join(jobDir, 'draft.mp4');
      return {
        steps: [
          {
            command: python,
            args: [
              script,
              '--model',
              weights,
              'draft',
              '--prompt',
              s.prompt,
              '--height',
              s.height,
              '--width',
              s.width,
              '--frames',
              s.frames,
              '--seed',
              s.seed,
              '--out',
              outputFile,
            ],
          },
        ],
        outputFile,
        mediaType: 'video',
        model: 'ltx-2.3-distilled-q4-stage1',
        timeoutSeconds: 900,
        notes: notes(request),
      };
    },
  };
  const final: Runner = {
    id: 'ltx-final',
    capability: 'video',
    matches: (request) => wantsLtx(request) && request.quality !== 'draft',
    unavailable: () => missing([cli, weights]),
    plan({ request, jobDir }: PlanContext): Plan {
      const s = shape(request);
      const outputFile = join(jobDir, 'final.mp4');
      return {
        steps: [
          {
            command: cli,
            args: [
              'generate',
              '--distilled',
              '--model',
              weights,
              '-H',
              s.height,
              '-W',
              s.width,
              '-f',
              s.frames,
              '--frame-rate',
              String(FPS),
              '--seed',
              s.seed,
              '--prompt',
              s.prompt,
              '-o',
              outputFile,
            ],
          },
        ],
        outputFile,
        mediaType: 'video',
        model: 'ltx-2.3-distilled-q4',
        timeoutSeconds: 1800,
        notes: notes(request),
      };
    },
  };
  return [draft, final];
}

/**
 * FLUX.2 klein 4B (4-bit) pictures through mflux, about 30 s.
 * @param layout Where things are.
 */
export function fluxRunner(layout: MacLayout): Runner {
  const cli = join(layout.models, 'mflux', '.venv', 'bin', 'mflux-generate-flux2');
  return {
    id: 'flux2-klein',
    capability: 'image',
    matches: () => true,
    unavailable: () => missing([cli]),
    plan({ request, jobDir }: PlanContext): Plan {
      const outputFile = join(jobDir, 'image.png');
      return {
        steps: [
          {
            command: cli,
            args: [
              '--model',
              'flux2-klein-4b',
              '--quantize',
              '4',
              '--prompt',
              safePrompt(request.prompt),
              '--width',
              String(request.width ?? 1024),
              '--height',
              String(request.height ?? 1024),
              '--seed',
              String(request.seed ?? 1),
              '--output',
              outputFile,
            ],
          },
        ],
        outputFile,
        mediaType: 'image',
        model: 'flux2-klein-4b-q4',
        timeoutSeconds: 600,
      };
    },
  };
}

/**
 * Kokoro 82M speech through mlx-audio. The text is the request's prompt; a voice may be given in
 * `extras.mac.voice` (default `af_heart`; voices starting with `b` are British English).
 * @param layout Where things are.
 */
export function kokoroRunner(layout: MacLayout): Runner {
  const python = join(layout.models, 'mlx-audio', '.venv', 'bin', 'python');
  return {
    id: 'kokoro',
    capability: 'speech',
    matches: () => true,
    unavailable: () => missing([python]),
    plan({ request, jobDir }: PlanContext): Plan {
      const extras = request.extras['mac'] as { voice?: unknown } | undefined;
      const voice =
        typeof extras?.voice === 'string' && /^[a-z]{2}_[a-z]+$/.test(extras.voice)
          ? extras.voice
          : 'af_heart';
      return {
        steps: [
          {
            command: python,
            args: [
              '-m',
              'mlx_audio.tts.generate',
              '--model',
              'mlx-community/Kokoro-82M-bf16',
              '--text',
              safePrompt(request.prompt),
              '--voice',
              voice,
              '--lang_code',
              voice.startsWith('b') ? 'b' : 'a',
              '--output_path',
              jobDir,
              '--file_prefix',
              'speech',
              '--join_audio',
            ],
          },
        ],
        outputFile: join(jobDir, 'speech.wav'),
        mediaType: 'audio',
        model: 'kokoro-82m',
        timeoutSeconds: 300,
      };
    },
  };
}

/**
 * ACE-Step 1.5 turbo with the 1.7B planner for music. Needs `packages/model-server/mac/acestep_generate.py`, which the
 * Mac session writes from `spikes/mac/scripts/acestep_cue.py` (plan 09c): it takes free text instead of a cue id.
 * Lyrics may be given in `extras.mac.lyrics`.
 * @param layout Where things are.
 */
export function aceStepRunner(layout: MacLayout): Runner {
  const python = join(layout.models, 'ace-step', 'src', '.venv', 'bin', 'python');
  const script = join(layout.repo, 'packages', 'model-server', 'mac', 'acestep_generate.py');
  return {
    id: 'ace-step',
    capability: 'music',
    matches: () => true,
    unavailable: () => missing([python, script]),
    plan({ request, jobDir }: PlanContext): Plan {
      const extras = request.extras['mac'] as { lyrics?: unknown } | undefined;
      const outputFile = join(jobDir, 'music.wav');
      return {
        steps: [
          {
            command: python,
            args: [
              script,
              '--prompt',
              safePrompt(request.prompt),
              '--seconds',
              String(Math.round(request.durationSeconds ?? 30)),
              '--seed',
              String(request.seed ?? 1),
              ...(typeof extras?.lyrics === 'string' ? ['--lyrics', extras.lyrics] : []),
              '--out',
              outputFile,
            ],
          },
        ],
        outputFile,
        mediaType: 'audio',
        model: 'ace-step-1.5-turbo-lm1.7b',
        timeoutSeconds: 900,
      };
    },
  };
}

/**
 * Every real runner, in the order they are asked.
 * @param layout Where things are.
 */
export function macRunners(layout: MacLayout): Runner[] {
  return [
    h3Runner(layout),
    ...ltxRunners(layout),
    fluxRunner(layout),
    kokoroRunner(layout),
    aceStepRunner(layout),
  ];
}
