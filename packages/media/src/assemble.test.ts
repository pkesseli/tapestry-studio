import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, expect, test } from 'vitest';
import { assembleFilm } from './assemble';
import { ffmpegAvailable, ffmpegTools, probe, run } from './ffmpeg';

const tools = ffmpegTools(process.env);
let available = false;
const root = mkdtempSync(join(tmpdir(), 'tapestry-media-'));

/**
 * Makes a test file with ffmpeg's built-in sources.
 * @param name File name in the test folder.
 * @param args Inputs and settings.
 */
async function make(name: string, args: string[]): Promise<string> {
  await run(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...args, join(root, name)]);
  return name;
}

beforeAll(async () => {
  available = await ffmpegAvailable(tools);
  if (!available) return;
  // A small 2 s clip with sound, a silent 1 s clip, a 3 s spoken line and 10 s of music.
  await make('clip.mp4', [
    '-f',
    'lavfi',
    '-i',
    'testsrc=s=416x224:r=24:d=2',
    '-f',
    'lavfi',
    '-i',
    'sine=f=300:d=2',
    '-shortest',
  ]);
  await make('silent.mp4', ['-f', 'lavfi', '-i', 'testsrc=s=832x448:r=24:d=1']);
  await make('line.wav', ['-f', 'lavfi', '-i', 'sine=f=500:d=3']);
  await make('music.wav', ['-f', 'lavfi', '-i', 'sine=f=200:d=10']);
});

test('shots, a held frame under a longer line, a missing shot and music become one film', async (context) => {
  if (!available) context.skip();
  const output = join(root, 'exports', 'film.mp4');
  const steps: number[] = [];
  const seconds = await assembleFilm(
    [
      {
        music: 'music.wav',
        shots: [
          { video: 'clip.mp4', seconds: 2, line: false },
          // The line runs 3 s over a 1 s video: the last frame is held.
          { video: 'silent.mp4', speech: 'line.wav', seconds: 1, line: true },
        ],
      },
      // Not made yet: black for its planned length.
      { shots: [{ seconds: 1.5, line: false }] },
    ],
    { tools, root, output, onProgress: (done) => steps.push(done) },
  );
  expect(seconds).toBeCloseTo(2 + 3.3 + 1.5, 1);
  const film = await probe(tools, output);
  expect(film).toMatchObject({ hasVideo: true, hasAudio: true });
  expect(film.seconds).toBeGreaterThan(6.5);
  expect(film.seconds).toBeLessThan(7.2);
  expect(steps.at(-1)).toBe(5);
}, 60_000);

test('an empty film is refused with a plain reason', async (context) => {
  if (!available) context.skip();
  await expect(assembleFilm([], { tools, root, output: join(root, 'empty.mp4') })).rejects.toThrow(
    /nothing to put in the film/,
  );
});
