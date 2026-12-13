import type { Capability, GenerationRequest } from '@tapestry/core';
import { checkRequestLimits } from '../limits';
import { ProviderError } from '../types';
import type {
  PollResult,
  Provider,
  ProviderConfig,
  ProviderDefinition,
  ProviderManifest,
} from '../types';
import { pinnedFetch } from './pinned-fetch';
import { HealthSchema, JobViewSchema } from './protocol';
import type { Health, InputFile, JobView, SubmitBody } from './protocol';

/** Video limits: LTX makes 97 frames (4.04 s) and MiniMax H3 107 frames (4.46 s) at 24 fps. */
const VIDEO_LIMITS = { maxDurationSeconds: 4.5, maxImageReferences: 3, maxTotalReferences: 3 };

/** Manifest of the "my Mac" provider, the model server in `packages/model-server`. */
export const MAC_MANIFEST: ProviderManifest = {
  id: 'mac',
  name: 'My Mac (model server)',
  version: '1.0.0',
  capabilities: ['video', 'image', 'speech', 'music'],
  limits: { video: VIDEO_LIMITS },
  config: {
    url: {
      label: 'Server address',
      type: 'url',
      required: true,
      description: 'For example https://my-mac.local:8765.',
    },
    token: { label: 'Server token', type: 'secret', required: true },
    certificate: {
      label: 'Server certificate',
      type: 'string',
      required: false,
      description: "Contents of the server's cert.pem; the app then trusts only that certificate.",
    },
  },
  paid: false,
  local: true,
};

/**
 * Rough waiting time in seconds on the M4 Pro 48 GB (measured, see doc/readme/providers.md). Shown before a job starts.
 * @param request What is being made.
 */
export function expectedSeconds(request: GenerationRequest): number {
  const h3 = request.provider.model?.startsWith('minimax-h3');
  const byCapability: Partial<Record<Capability, number>> = { image: 30, speech: 10, music: 50 };
  // A voice made from a description, or a line copied from such a voice: Qwen3-TTS 1.7B, slower than Kokoro (UNVERIFIED).
  const qwenVoice =
    request.audioInputs.length > 0 || 'voiceDesign' in ((request.extras['mac'] ?? {}) as object);
  if (request.capability === 'speech' && qwenVoice) return 40;
  if (request.capability !== 'video') return byCapability[request.capability] ?? 60;
  if (h3) return 1000;
  return request.quality === 'draft' ? 70 : 170;
}

/** The parts of `fetch` the provider uses; tests may pass their own. */
export type Fetch = typeof fetch;

/**
 * The HTTP client for a configuration: one that trusts only the server's own certificate when one is configured,
 * otherwise the global `fetch` (for plain HTTP on this computer, or tests).
 * @param config `certificate` (PEM), if any.
 */
function clientFor(config: ProviderConfig): Fetch {
  const certificate = config['certificate'];
  return typeof certificate === 'string' && certificate.trim() ? pinnedFetch(certificate) : fetch;
}

/**
 * Turns an HTTP failure into the error the queue understands: client errors are permanent, server errors and network
 * problems are worth retrying.
 * @param status HTTP status.
 * @param reason The server's explanation.
 */
function httpError(status: number, reason: string): ProviderError {
  if (status === 401 || status === 403) {
    return new ProviderError('The model server refused the token. Check the server token.', false);
  }
  return new ProviderError(`The model server said: ${reason}`, status >= 500 || status === 429);
}

/**
 * Creates the provider that sends work to a model server on another computer.
 * @param config `url`, `token` and optionally the server's `certificate`.
 * @param fetchImpl HTTP client (default: pinned to `certificate` if given, else the global `fetch`).
 */
export function createRemoteProvider(
  config: ProviderConfig,
  fetchImpl: Fetch = clientFor(config),
): Provider {
  const base = String(config['url'] ?? '').replace(/\/+$/, '');
  const token = String(config['token'] ?? '');

  /**
   * Calls the server.
   * @param path Path starting with `/v1/`.
   * @param init Request settings.
   */
  const call = async (path: string, init: RequestInit = {}): Promise<Response> => {
    let response: Response;
    try {
      response = await fetchImpl(`${base}${path}`, {
        ...init,
        headers: { authorization: `Bearer ${token}`, ...init.headers },
      });
    } catch (error) {
      throw new ProviderError(
        `Cannot reach the model server at ${base}. Is it running and awake? (${(error as Error).message})`,
        true,
      );
    }
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      throw httpError(response.status, body.error ?? response.statusText);
    }
    return response;
  };

  /**
   * Calls the server for a job description.
   * @param path Path starting with `/v1/`.
   * @param init Request settings.
   */
  const job = async (path: string, init?: RequestInit): Promise<JobView> =>
    JobViewSchema.parse(await (await call(path, init)).json());

  return {
    manifest: MAC_MANIFEST,
    estimate(request) {
      const reason = checkRequestLimits(request, MAC_MANIFEST);
      if (reason) return { ok: false, reason };
      return {
        ok: true,
        estimate: {
          cost: 0,
          seconds: expectedSeconds(request),
          notes: 'Runs on your own Mac: free',
        },
      };
    },
    async submit(request, context) {
      const reason = checkRequestLimits(request, MAC_MANIFEST);
      if (reason) throw new ProviderError(reason, false);
      const wanted = new Map<string, InputFile['mediaType']>([
        ...request.references.map((r) => [r.path, r.mediaType] as const),
        ...request.audioInputs.map((path) => [path, 'audio'] as const),
      ]);
      const files = await Promise.all(
        [...wanted].map(async ([path, mediaType]) => ({
          path,
          mediaType,
          dataBase64: Buffer.from(await context.readFile(path)).toString('base64'),
        })),
      );
      const body: SubmitBody = { idempotencyKey: context.idempotencyKey, request, files };
      const view = await job('/v1/jobs', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      return view.id;
    },
    async poll(ref): Promise<PollResult> {
      const view = await job(`/v1/jobs/${encodeURIComponent(ref)}`);
      if (view.status === 'failed') {
        return {
          status: 'failed',
          error: view.error ?? { message: 'The model failed without a reason', retryable: false },
        };
      }
      if (view.status !== 'succeeded') return { status: view.status };
      const outputs = await Promise.all(
        view.outputs.map(async (output) => {
          const file = await call(
            `/v1/jobs/${encodeURIComponent(ref)}/outputs/${encodeURIComponent(output.name)}`,
          );
          return {
            mediaType: output.mediaType,
            fileName: output.name,
            bytes: new Uint8Array(await file.arrayBuffer()),
          };
        }),
      );
      return {
        status: 'succeeded',
        outputs,
        info: {
          model: view.model ?? 'unknown',
          ...(view.seed !== undefined && { seed: view.seed }),
        },
        actualCost: 0,
      };
    },
    async cancel(ref) {
      await job(`/v1/jobs/${encodeURIComponent(ref)}`, { method: 'DELETE' });
    },
  };
}

/**
 * Asks a server which models it can run right now.
 * @param config `url`, `token` and optionally the server's `certificate`.
 * @param fetchImpl HTTP client (default: as for `createRemoteProvider`).
 * @throws {ProviderError} When the server cannot be reached or refuses the token.
 */
export async function serverHealth(
  config: ProviderConfig,
  fetchImpl: Fetch = clientFor(config),
): Promise<Health> {
  const base = String(config['url'] ?? '').replace(/\/+$/, '');
  let response: Response;
  try {
    response = await fetchImpl(`${base}/v1/health`, {
      headers: { authorization: `Bearer ${String(config['token'] ?? '')}` },
    });
  } catch (error) {
    throw new ProviderError(
      `Cannot reach the model server at ${base} (${(error as Error).message})`,
      true,
    );
  }
  if (!response.ok) throw httpError(response.status, response.statusText);
  return HealthSchema.parse(await response.json());
}

/** The model server provider as a registrable definition. */
export const macProviderDefinition: ProviderDefinition = {
  manifest: MAC_MANIFEST,
  create: (config) => createRemoteProvider(config),
};
