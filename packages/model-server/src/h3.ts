import { join } from 'node:path';
import type { Plan, PlanContext, Runner } from './runner';
import { FPS, frameCount, missing, safePrompt } from './shared';
import type { MacLayout } from './shared';

/**
 * MiniMax H3 with reference pictures (stable-diffusion.cpp, turbo LoRA): about 15 to 18 minutes, but characters stay
 * recognisable. Chosen by asking for model `minimax-h3-r2v`. Licence terms are disputed; see providers.md.
 * @param layout Where things are.
 */
export function h3Runner(layout: MacLayout): Runner {
  const models = join(layout.models, 'comfyui', 'src', 'models');
  const cli = join(layout.models, 'sdcpp', 'build', 'bin', 'sd-cli');
  const unet = join(models, 'unet', 'minimax_h3_ref2va_pruned-Q8_0.gguf');
  const text = join(models, 'text_encoders', 'qwen3vl_32b_minimax_h3-Q4_K_M.gguf');
  const lora = 'minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16';
  return {
    id: 'h3-r2v',
    capability: 'video',
    matches: (request) => request.provider.model === 'minimax-h3-r2v',
    unavailable: () => missing([cli, unet, text]),
    plan({ request, jobDir, inputs }: PlanContext): Plan {
      const pictures = inputs.filter((input) => input.mediaType === 'image');
      if (pictures.length === 0) {
        throw new Error('MiniMax H3 needs reference pictures; add a look to someone in the shot');
      }
      const tags = pictures.map((_, i) => `<Picture ${i + 1}> is a reference.`).join(' ');
      const webm = join(jobDir, 'h3.webm');
      const outputFile = join(jobDir, 'h3.mp4');
      return {
        steps: [
          {
            command: cli,
            args: [
              '-M',
              'vid_gen',
              '--diffusion-model',
              unet,
              '--vae',
              join(models, 'vae', 'minimax_h3_video_vae_fp16.safetensors'),
              '--audio-vae',
              join(models, 'vae', 'minimax_h3_audio_vae_fp32.safetensors'),
              '--llm',
              text,
              '--lora-model-dir',
              join(models, 'loras'),
              '-p',
              `${safePrompt(request.prompt)} ${tags} <lora:${lora}:1>`,
              ...pictures.flatMap((picture) => ['-r', picture.file]),
              '--cfg-scale',
              '1.0',
              '-W',
              String(request.width ?? 832),
              '-H',
              String(request.height ?? 480),
              '--fps',
              String(FPS),
              '--video-frames',
              String(frameCount(request.durationSeconds ?? 4.46, 17, 5)),
              '--steps',
              '4',
              '-s',
              String(request.seed ?? 1),
              '--rng',
              'cpu',
              '--params-backend',
              'disk',
              '--mmap',
              '--vae-tiling',
              '-v',
              '-o',
              webm,
            ],
          },
          {
            command: 'ffmpeg',
            args: [
              '-loglevel',
              'error',
              '-y',
              '-i',
              webm,
              '-c:v',
              'libx264',
              '-crf',
              '18',
              '-pix_fmt',
              'yuv420p',
              '-c:a',
              'aac',
              '-b:a',
              '192k',
              outputFile,
            ],
          },
        ],
        outputFile,
        mediaType: 'video',
        model: 'minimax-h3-r2v-turbo-q8',
        timeoutSeconds: 3600,
        notes: ['MiniMax audio is often unusable (wrong languages): treat it as ambience only'],
      };
    },
  };
}
