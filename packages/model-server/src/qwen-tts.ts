import { join } from 'node:path';
import type { GenerationRequest } from '@tapestry/core';
import type { Plan, PlanContext, Runner } from './runner';
import { missing, safePrompt } from './shared';
import type { MacLayout } from './shared';

/** Qwen3-TTS model that makes a voice from a description (Apache-2.0, mlx-community conversion). */
const DESIGN_MODEL = 'mlx-community/Qwen3-TTS-12Hz-1.7B-VoiceDesign-bf16';

/** Qwen3-TTS model that speaks in a copy of a voice sample (Apache-2.0, mlx-community conversion). */
const CLONE_MODEL = 'mlx-community/Qwen3-TTS-12Hz-1.7B-Base-bf16';

/**
 * The `mac` extras of a speech request.
 * @param request The request.
 */
function macExtras(request: GenerationRequest): { voiceDesign?: string; sampleText?: string } {
  const extras = request.extras['mac'];
  if (typeof extras !== 'object' || extras === null) return {};
  const { voiceDesign, sampleText } = extras as Record<string, unknown>;
  return {
    ...(typeof voiceDesign === 'string' && voiceDesign.trim() && { voiceDesign }),
    ...(typeof sampleText === 'string' && sampleText.trim() && { sampleText }),
  };
}

/**
 * Voices made from words and lines spoken in them, with Qwen3-TTS through mlx-audio (the same environment as Kokoro).
 * `qwen3-voice-design` makes a sample from a description (`extras.mac.voiceDesign`, passed as `--instruct`);
 * `qwen3-voice-clone` speaks a line in a copy of a sample (the request's audio input, with its words in
 * `extras.mac.sampleText`). Both write `speech.wav` like Kokoro, and must come before Kokoro in the runner list.
 *
 * UNVERIFIED (2026-12-13): flags are taken from mlx-audio's `tts/generate.py` and Qwen3-TTS README on main (`--instruct`,
 * `--ref_audio`, `--ref_text`, `--lang_code English`); the Mac's mlx-audio 0.6.5 may predate Qwen3-TTS support, and
 * speed and memory are unmeasured. Weights download from Hugging Face on first use (about 4.5 GB each).
 * @param layout Where things are.
 */
export function qwenVoiceRunners(layout: MacLayout): Runner[] {
  const python = join(layout.models, 'mlx-audio', '.venv', 'bin', 'python');
  /**
   * The mlx-audio command for a model.
   * @param model Model id.
   * @param request The request (its prompt is the text spoken).
   * @param jobDir Folder of the job.
   * @param extra Model-specific arguments.
   */
  const speak = (
    model: string,
    request: GenerationRequest,
    jobDir: string,
    extra: string[],
  ): Plan => ({
    steps: [
      {
        command: python,
        args: [
          '-m',
          'mlx_audio.tts.generate',
          '--model',
          model,
          '--text',
          safePrompt(request.prompt),
          ...extra,
          '--lang_code',
          'English',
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
    model: model.split('/')[1] ?? model,
    timeoutSeconds: 900,
  });
  const design: Runner = {
    id: 'qwen3-voice-design',
    capability: 'speech',
    matches: (request) => macExtras(request).voiceDesign !== undefined,
    unavailable: () => missing([python]),
    plan({ request, jobDir }: PlanContext): Plan {
      const description = macExtras(request).voiceDesign ?? '';
      return speak(DESIGN_MODEL, request, jobDir, ['--instruct', safePrompt(description)]);
    },
  };
  const clone: Runner = {
    id: 'qwen3-voice-clone',
    capability: 'speech',
    matches: (request) => request.audioInputs.length > 0,
    unavailable: () => missing([python]),
    plan({ request, jobDir, inputs }: PlanContext): Plan {
      const sample = inputs.find((input) => input.mediaType === 'audio');
      if (!sample) throw new Error('The voice sample did not arrive');
      const { sampleText } = macExtras(request);
      return speak(CLONE_MODEL, request, jobDir, [
        '--ref_audio',
        sample.file,
        // Without the words, mlx-audio transcribes the sample first (slower, and may mishear).
        ...(sampleText ? ['--ref_text', safePrompt(sampleText)] : []),
      ]);
    },
  };
  return [design, clone];
}
