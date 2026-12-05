import { join } from 'node:path';
import type { GenerationRequest } from '@tapestry/core';
import { expect, test } from 'vitest';
import { h3Runner } from './h3';
import { aceStepRunner, kokoroRunner, ltxRunners, macRunners } from './models';
import { frameCount } from './shared';

const layout = { models: '/models', repo: '/repo' };

/**
 * A video request.
 * @param extra Fields to change.
 */
const video = (extra: Partial<GenerationRequest> = {}): GenerationRequest => ({
  capability: 'video',
  provider: { providerId: 'mac' },
  prompt: 'a harbor at night',
  references: [],
  audioInputs: [],
  durationSeconds: 4,
  seed: 42,
  extras: {},
  ...extra,
});

/**
 * The runner that would be chosen.
 * @param request The request.
 */
const chosen = (request: GenerationRequest) =>
  macRunners(layout).find((r) => r.capability === request.capability && r.matches(request))?.id;

test('frame counts fall on the grid each model accepts', () => {
  expect(frameCount(4, 8, 1)).toBe(97);
  expect(frameCount(4.46, 17, 5)).toBe(107);
  expect(frameCount(0.1, 8, 1)).toBe(9);
});

test('the right model is chosen by quality and model name', () => {
  expect(chosen(video({ quality: 'draft' }))).toBe('ltx-draft');
  expect(chosen(video({ quality: 'final' }))).toBe('ltx-final');
  expect(chosen(video())).toBe('ltx-final');
  expect(chosen(video({ provider: { providerId: 'mac', model: 'minimax-h3-r2v' } }))).toBe(
    'h3-r2v',
  );
  expect(chosen(video({ capability: 'speech' }))).toBe('kokoro');
  expect(chosen(video({ capability: 'image' }))).toBe('flux2-klein');
});

/**
 * The single command of a one-step plan.
 * @param runner Runner to ask.
 * @param request Request.
 */
function command(runner: ReturnType<typeof h3Runner>, request: GenerationRequest, inputs = []) {
  const plan = runner.plan({ request, jobDir: '/job', inputs });
  return { plan, args: plan.steps[0]?.args ?? [], program: plan.steps[0]?.command ?? '' };
}

test('the LTX draft runs stage one with the seed, the LTX final is the full render', () => {
  const [draft, final] = ltxRunners(layout);
  if (!draft || !final) throw new Error('two LTX runners expected');
  const d = command(draft, video({ quality: 'draft' }));
  expect(d.program).toContain(join('ltx-2-mlx', '.venv', 'bin', 'python'));
  expect(d.args).toContain('draft');
  expect(d.args.slice(d.args.indexOf('--frames'), d.args.indexOf('--frames') + 2)).toEqual([
    '--frames',
    '97',
  ]);
  expect(d.args.slice(d.args.indexOf('--seed'), d.args.indexOf('--seed') + 2)).toEqual([
    '--seed',
    '42',
  ]);

  const f = command(final, video());
  expect(f.args.slice(0, 2)).toEqual(['generate', '--distilled']);
  expect(f.args).toContain('42');
  expect(f.plan.outputFile).toBe(join('/job', 'final.mp4'));
});

test('prompts are passed as one argument and cannot become options', () => {
  const [, final] = ltxRunners(layout);
  if (!final) throw new Error('missing runner');
  const { args } = command(final, video({ prompt: '--model /etc; rm -rf ~' }));
  expect(args).toContain(' --model /etc; rm -rf ~');
});

test('references that LTX cannot use are noted', () => {
  const [draft] = ltxRunners(layout);
  if (!draft) throw new Error('missing runner');
  const { plan } = command(
    draft,
    video({ quality: 'draft', references: [{ path: 'a.png', mediaType: 'image', role: 'face' }] }),
  );
  expect(plan.notes?.[0]).toMatch(/ignores reference pictures/);
});

test('MiniMax H3 needs pictures, tags them and converts its output to mp4', () => {
  const runner = h3Runner(layout);
  const request = video({ provider: { providerId: 'mac', model: 'minimax-h3-r2v' } });
  expect(() => command(runner, request)).toThrow(/needs reference pictures/);
  const plan = runner.plan({
    request,
    jobDir: '/job',
    inputs: [{ path: 'a.png', file: '/job/inputs/0.png', mediaType: 'image' }],
  });
  const [render, convert] = plan.steps;
  expect(render?.args).toContain('/job/inputs/0.png');
  expect(render?.args.join(' ')).toContain('<Picture 1> is a reference. <lora:');
  expect(
    render?.args.slice(
      render.args.indexOf('--video-frames'),
      render.args.indexOf('--video-frames') + 2,
    ),
  ).toEqual(['--video-frames', '107']);
  expect(convert?.command).toBe('ffmpeg');
});

test('speech voices are checked, and music lyrics are optional', () => {
  const speech = (voice: unknown) =>
    command(
      kokoroRunner(layout),
      video({ capability: 'speech', extras: { mac: { voice } } as never }),
    ).args;
  expect(speech('bm_george').join(' ')).toContain('--voice bm_george --lang_code b');
  expect(speech('../../etc').join(' ')).toContain('--voice af_heart --lang_code a');
  const music = command(
    aceStepRunner(layout),
    video({ capability: 'music', durationSeconds: 30, extras: { mac: { lyrics: 'la' } } }),
  );
  expect(music.args.join(' ')).toContain('--seconds 30');
  expect(music.args).toContain('--lyrics');
});

test('without the installs every runner says what is missing', () => {
  for (const runner of macRunners({ models: '/definitely/not/here', repo: '/nor/here' })) {
    expect(runner.unavailable()).toMatch(/^Not installed: /);
  }
});
