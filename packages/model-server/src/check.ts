import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import type { Capability, GenerationRequest, Quality } from '@tapestry/core';
import { createRemoteProvider, serverHealth } from '@tapestry/providers';

const HELP = `Checks a model server from the computer that will use it.

  pnpm model-check [--url <address>] [--token <token>] [--cert <file>] [--make <kind>] [--out <folder>]

  --url     Default: TAPESTRY_MODEL_SERVER_URL or https://127.0.0.1:8765
  --token   Default: TAPESTRY_MODEL_SERVER_TOKEN
  --cert    The server's cert.pem, needed for https (default: TAPESTRY_MODEL_SERVER_CERT)
  --make    video-draft, video-final, image, speech or music: make one small thing and save it
  --model   Model name for the request, for example minimax-h3-r2v
  --prompt  What to make
  --ref     A reference picture to send along (repeatable), needed by minimax-h3-r2v
  --describe  With --make speech: a voice in words, made by Qwen3-TTS (for example "hoarse, low, slow")
  --sample    With --make speech: a .wav to copy the voice of (Qwen3-TTS); --sample-text gives its exact words
  --out     Folder for the result (default ./model-check-out)

Without --make it only lists which models are ready.`;

const { values } = parseArgs({
  options: {
    url: {
      type: 'string',
      default: process.env['TAPESTRY_MODEL_SERVER_URL'] ?? 'https://127.0.0.1:8765',
    },
    token: { type: 'string', default: process.env['TAPESTRY_MODEL_SERVER_TOKEN'] ?? '' },
    cert: { type: 'string', default: process.env['TAPESTRY_MODEL_SERVER_CERT'] ?? '' },
    make: { type: 'string' },
    model: { type: 'string' },
    ref: { type: 'string', multiple: true, default: [] },
    describe: { type: 'string' },
    sample: { type: 'string' },
    'sample-text': { type: 'string' },
    prompt: {
      type: 'string',
      default: 'A small fishing harbor at night in steady rain. Static wide shot.',
    },
    out: { type: 'string', default: 'model-check-out' },
    help: { type: 'boolean', default: false },
  },
});

if (values.help || !values.token) {
  console.log(HELP);
  if (!values.token) console.error('\nGive the token with --token or TAPESTRY_MODEL_SERVER_TOKEN.');
  process.exit(values.help ? 0 : 2);
}

try {
  const config = {
    url: values.url,
    token: values.token,
    ...(values.cert && { certificate: await readFile(values.cert, 'utf8') }),
  };
  const health = await serverHealth(config);
  console.log(`Connected to ${values.url} (protocol ${health.apiVersion})`);
  for (const r of health.runners) {
    console.log(
      `  ${r.available ? 'ready  ' : 'missing'} ${r.id.padEnd(14)} ${r.capability}${r.reason ? `  ${r.reason}` : ''}`,
    );
  }
  if (values.make) {
    const [kind, tier] = values.make.split('-') as [Capability, Quality | undefined];
    const request: GenerationRequest = {
      capability: kind,
      provider: { providerId: 'mac', ...(values.model && { model: values.model }) },
      prompt: values.prompt,
      references: values.ref.map((file) => ({
        path: basename(file),
        mediaType: 'image' as const,
        role: 'face' as const,
      })),
      audioInputs: values.sample ? [basename(values.sample)] : [],
      durationSeconds: kind === 'video' ? 4 : kind === 'music' ? 30 : 3,
      seed: 1,
      ...(tier && { quality: tier }),
      extras: {
        mac: {
          ...(values.describe && { voiceDesign: values.describe }),
          ...(values['sample-text'] && { sampleText: values['sample-text'] }),
        },
      },
    };
    const provider = createRemoteProvider(config);
    const started = Date.now();
    const ref = await provider.submit(request, {
      idempotencyKey: `check-${started}`,
      readFile: (path) => {
        const file = [...values.ref, ...(values.sample ? [values.sample] : [])].find(
          (candidate) => basename(candidate) === path,
        );
        return file ? readFile(file) : Promise.reject(new Error(`not a reference: ${path}`));
      },
    });
    console.log(`Submitted (${ref}). Waiting...`);
    for (;;) {
      const result = await provider.poll(ref);
      if (result.status === 'pending' || result.status === 'running') {
        await new Promise((resolve) => setTimeout(resolve, 3000));
        continue;
      }
      if (result.status !== 'succeeded') {
        console.error(result.status === 'failed' ? `Failed: ${result.error.message}` : 'Cancelled');
        process.exit(1);
      }
      await mkdir(values.out, { recursive: true });
      for (const output of result.outputs) {
        const file = join(values.out, `${values.make}-${output.fileName}`);
        await writeFile(file, output.bytes);
        console.log(
          `Done in ${Math.round((Date.now() - started) / 1000)} s: ${file} (${output.bytes.length} bytes)`,
        );
      }
      break;
    }
  }
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
