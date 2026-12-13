import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { probe, run } from './ffmpeg';
import type { FfmpegTools } from './ffmpeg';

/** One shot to put in the film (project-relative paths). Matches the service's film plan. */
export interface AssemblyShot {
  video?: string;
  speech?: string;
  /** Length to use when there is no video. */
  seconds: number;
  /** A spoken line: the video's own sound is left out, the reading is laid over it. */
  line: boolean;
}

/** One scene to put in the film. */
export interface AssemblyScene {
  music?: string;
  shots: AssemblyShot[];
}

/** Where to read and write while assembling. */
export interface AssemblyOptions {
  tools: FfmpegTools;
  /** Absolute path of the project folder; the plan's paths are relative to it. */
  root: string;
  /** Absolute path of the film to write. */
  output: string;
  /**
   * Reports progress, one step per shot plus one per scene.
   * @param done Steps finished.
   * @param total All steps.
   */
  onProgress?(done: number, total: number): void;
}

/** Size, frame rate and sound of the finished film; every piece is made to match so they join without re-encoding. */
const WIDTH = 1280;
const HEIGHT = 720;
const FPS = 24;
const ENCODE = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p'];
const AUDIO = ['-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2'];

/** How loud things are mixed: a video's own sound under action, the music under everything. */
const AMBIENCE_VOLUME = 0.7;
const MUSIC_VOLUME = 0.3;

/** Silence after a spoken line before the next shot, in seconds. */
const LINE_TAIL = 0.3;

/**
 * Writes one shot as a piece of the film: the picture scaled into the frame (black when there is no video yet, the
 * last frame held while a spoken line is longer than the video), with the reading for a line, the video's own sound for
 * action, or silence.
 * @param shot The shot.
 * @param options Tools and folders.
 * @param out Where to write the piece.
 * @returns The piece's length in seconds.
 */
async function writeShot(
  shot: AssemblyShot,
  options: AssemblyOptions,
  out: string,
): Promise<number> {
  const { tools, root } = options;
  const video = shot.video ? resolve(root, shot.video) : undefined;
  const speech = shot.speech ? resolve(root, shot.speech) : undefined;
  const v = video ? await probe(tools, video) : undefined;
  const s = speech ? await probe(tools, speech) : undefined;
  const pictureSeconds = v?.seconds || shot.seconds;
  const length = s ? Math.max(pictureSeconds, s.seconds + LINE_TAIL) : pictureSeconds;
  const inputs = video
    ? ['-i', video]
    : ['-f', 'lavfi', '-t', String(length), '-i', `color=c=black:s=${WIDTH}x${HEIGHT}:r=${FPS}`];
  let audioIn: string;
  if (speech) {
    inputs.push('-i', speech);
    audioIn = '[1:a]';
  } else if (v?.hasAudio && !shot.line) {
    audioIn = `[0:a]volume=${AMBIENCE_VOLUME},`;
  } else {
    inputs.push('-f', 'lavfi', '-t', String(length), '-i', 'anullsrc=r=48000:cl=stereo');
    audioIn = '[1:a]';
  }
  const hold = Math.max(0, length - pictureSeconds);
  // The audio chain starts with a stream label alone ("[1:a]") or a label and a filter ("[0:a]volume=0.7,").
  const filter = [
    `[0:v]scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=decrease,` +
      `pad=${WIDTH}:${HEIGHT}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=${FPS},format=yuv420p,` +
      `tpad=stop_mode=clone:stop_duration=${hold.toFixed(3)},trim=duration=${length.toFixed(3)}[v]`,
    `${audioIn}aformat=sample_rates=48000:channel_layouts=stereo,apad,` +
      `atrim=duration=${length.toFixed(3)}[a]`,
  ];
  await run(tools.ffmpeg, [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    ...inputs,
    '-filter_complex',
    filter.join(';'),
    '-map',
    '[v]',
    '-map',
    '[a]',
    '-t',
    length.toFixed(3),
    ...ENCODE,
    ...AUDIO,
    out,
  ]);
  return length;
}

/**
 * Joins pieces that were all written with the same settings, without re-encoding.
 * @param tools The ffmpeg tools.
 * @param pieces Absolute paths, in order.
 * @param out Where to write the result.
 */
async function join_(tools: FfmpegTools, pieces: readonly string[], out: string): Promise<void> {
  const list = `${out}.txt`;
  const quote = (path: string) => `file '${path.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`;
  await writeFile(list, pieces.map(quote).join('\n'), 'utf8');
  await run(tools.ffmpeg, [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    list,
    '-c',
    'copy',
    out,
  ]);
}

/**
 * Lays music under a scene, quieter than the dialogue, fading out at the end; the picture is copied as it is.
 * @param tools The ffmpeg tools.
 * @param scene The joined scene.
 * @param music Absolute path of the music.
 * @param seconds The scene's length.
 * @param out Where to write the result.
 */
async function addMusic(
  tools: FfmpegTools,
  scene: string,
  music: string,
  seconds: number,
  out: string,
): Promise<void> {
  const fadeStart = Math.max(0, seconds - 2).toFixed(3);
  await run(tools.ffmpeg, [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-i',
    scene,
    '-i',
    music,
    '-filter_complex',
    `[1:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=${MUSIC_VOLUME},apad,` +
      `atrim=duration=${seconds.toFixed(3)},afade=t=in:d=1,afade=t=out:st=${fadeStart}:d=2[m];` +
      `[0:a][m]amix=inputs=2:duration=first:normalize=0[a]`,
    '-map',
    '0:v',
    '-map',
    '[a]',
    '-c:v',
    'copy',
    ...AUDIO,
    out,
  ]);
}

/**
 * Puts a film together from its scenes: every shot becomes a piece of the same size, frame rate and sound format, the
 * pieces of a scene are joined and the scene's music laid under them, and the scenes are joined into the film. Work
 * files go to a folder next to the output and are removed afterwards.
 * @param scenes The scenes, in order.
 * @param options Tools, folders and progress.
 * @returns The film's length in seconds.
 * @throws {Error} When ffmpeg fails (its message says why).
 */
export async function assembleFilm(
  scenes: readonly AssemblyScene[],
  options: AssemblyOptions,
): Promise<number> {
  const work = join(dirname(options.output), '.assembling');
  await rm(work, { recursive: true, force: true });
  await mkdir(work, { recursive: true });
  const total = scenes.reduce((sum, scene) => sum + scene.shots.length + 1, 0);
  let done = 0;
  const step = () => options.onProgress?.(++done, total);
  try {
    const parts: string[] = [];
    let filmSeconds = 0;
    for (const [i, scene] of scenes.entries()) {
      if (scene.shots.length === 0) {
        step();
        continue;
      }
      const pieces: string[] = [];
      let sceneSeconds = 0;
      for (const [j, shot] of scene.shots.entries()) {
        const piece = join(work, `s${i}-${j}.mp4`);
        sceneSeconds += await writeShot(shot, options, piece);
        pieces.push(piece);
        step();
      }
      const joined = join(work, `scene${i}.mp4`);
      await join_(options.tools, pieces, joined);
      if (scene.music) {
        const scored = join(work, `scene${i}-music.mp4`);
        await addMusic(
          options.tools,
          joined,
          resolve(options.root, scene.music),
          sceneSeconds,
          scored,
        );
        parts.push(scored);
      } else parts.push(joined);
      filmSeconds += sceneSeconds;
      step();
    }
    if (parts.length === 0) throw new Error('There is nothing to put in the film yet');
    await mkdir(dirname(options.output), { recursive: true });
    await join_(options.tools, parts, options.output);
    return filmSeconds;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
