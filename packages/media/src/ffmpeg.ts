import { execFile } from 'node:child_process';

/** Where the ffmpeg programs are. */
export interface FfmpegTools {
  /** The ffmpeg executable: a full path, or a name found on PATH. */
  ffmpeg: string;
  /** The ffprobe executable, next to ffmpeg. */
  ffprobe: string;
}

/**
 * The ffmpeg tools to use: `TAPESTRY_FFMPEG` (a path to ffmpeg; ffprobe is expected next to it) or the ones on PATH.
 * ffmpeg is an external program, never linked into the app (plan 15, 19: bundled as a separate binary later).
 * @param env Environment variables.
 */
export function ffmpegTools(env: Record<string, string | undefined>): FfmpegTools {
  const ffmpeg = env['TAPESTRY_FFMPEG'];
  if (!ffmpeg) return { ffmpeg: 'ffmpeg', ffprobe: 'ffprobe' };
  return {
    ffmpeg,
    ffprobe: ffmpeg.replace(/ffmpeg(\.exe)?$/i, (_m, exe?: string) => `ffprobe${exe ?? ''}`),
  };
}

/**
 * Runs a program without a shell and resolves with what it printed.
 * @param command The program.
 * @param args Its arguments, each passed as is.
 * @throws {Error} With the program's error output when it fails or cannot be started.
 */
export function run(command: string, args: readonly string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      command,
      [...args],
      { maxBuffer: 16 * 1024 * 1024, windowsHide: true },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr).trim().split('\n').slice(-3).join(' ');
          reject(new Error(`${command} failed: ${detail || error.message}`));
        } else resolve(String(stdout));
      },
    );
  });
}

/** What the film assembly needs to know about a media file. */
export interface Probe {
  /** Length in seconds. */
  seconds: number;
  hasVideo: boolean;
  hasAudio: boolean;
}

/**
 * Reads a file's length and which kinds of streams it has.
 * @param tools The ffmpeg tools.
 * @param file Absolute path.
 * @throws {Error} When the file cannot be read as media.
 */
export async function probe(tools: FfmpegTools, file: string): Promise<Probe> {
  const out = await run(tools.ffprobe, [
    '-v',
    'error',
    '-show_entries',
    'stream=codec_type:format=duration',
    '-of',
    'json',
    file,
  ]);
  const parsed = JSON.parse(out) as {
    streams?: { codec_type?: string }[];
    format?: { duration?: string };
  };
  const types = (parsed.streams ?? []).map((s) => s.codec_type);
  return {
    seconds: Number(parsed.format?.duration ?? 0) || 0,
    hasVideo: types.includes('video'),
    hasAudio: types.includes('audio'),
  };
}

/**
 * Whether the ffmpeg tools can be started.
 * @param tools The ffmpeg tools.
 */
export async function ffmpegAvailable(tools: FfmpegTools): Promise<boolean> {
  try {
    await run(tools.ffmpeg, ['-hide_banner', '-version']);
    await run(tools.ffprobe, ['-hide_banner', '-version']);
    return true;
  } catch {
    return false;
  }
}
