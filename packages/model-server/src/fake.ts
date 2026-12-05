import { join } from 'node:path';
import type { Capability, GenerationRequest } from '@tapestry/core';
import { gradientPng, hashString, placeholderVideo, tonedWav } from '@tapestry/providers';
import type { Plan, PlanContext, Runner } from './runner';

/** The fake model copies a prepared file after a delay, so everything except the real models can be tested. */
const COPY = [
  'const fs = require("fs");',
  'const [source, target, delay, fail] = process.argv.slice(1);',
  'setTimeout(() => { if (fail === "fail") { console.error("simulated failure"); process.exit(3); }',
  'fs.copyFileSync(source, target); }, Number(delay));',
].join(' ');

/** Options of the fake model. */
export interface FakeOptions {
  /** How long a job takes, in milliseconds. */
  delayMs?: number;
}

/**
 * A runner for one capability that makes placeholder media (a short clip, a gradient picture, a tone). A prompt that
 * contains `[fail]` fails, to test error handling.
 * @param capability What it pretends to make.
 * @param options Timing.
 */
export function fakeRunner(capability: Capability, options: FakeOptions = {}): Runner {
  const kinds: Partial<
    Record<Capability, { name: string; mediaType: 'video' | 'image' | 'audio' }>
  > = {
    video: { name: 'clip.mp4', mediaType: 'video' },
    image: { name: 'image.png', mediaType: 'image' },
    speech: { name: 'speech.wav', mediaType: 'audio' },
    music: { name: 'music.wav', mediaType: 'audio' },
  };
  const kind = kinds[capability] ?? { name: 'clip.mp4', mediaType: 'video' as const };
  /** The placeholder bytes for a request. */
  const content = (request: GenerationRequest): Uint8Array => {
    const seed = request.seed ?? hashString(request.prompt);
    if (kind.mediaType === 'image') return gradientPng(seed);
    if (kind.mediaType === 'audio') return tonedWav(seed, 1);
    return placeholderVideo();
  };
  return {
    id: `fake-${capability}`,
    capability,
    matches: () => true,
    unavailable: () => undefined,
    plan({ request, jobDir }: PlanContext): Plan {
      const source = join(jobDir, 'fake-source');
      const outputFile = join(jobDir, kind.name);
      return {
        files: [{ file: source, bytes: content(request) }],
        steps: [
          {
            command: process.execPath,
            args: [
              '-e',
              COPY,
              source,
              outputFile,
              String(options.delayMs ?? 50),
              request.prompt.includes('[fail]') ? 'fail' : 'ok',
            ],
          },
        ],
        outputFile,
        mediaType: kind.mediaType,
        model: `fake-${capability}`,
        timeoutSeconds: 60,
        notes: ['Placeholder media from the fake model'],
      };
    },
  };
}
