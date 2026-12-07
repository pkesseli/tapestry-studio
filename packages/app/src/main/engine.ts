import { readFileSync } from 'node:fs';
import {
  ProviderRegistry,
  macProviderDefinition,
  mockProviderDefinition,
} from '@tapestry/providers';
import type { OpenOptions } from '@tapestry/service';

/** How often a job on another computer is asked about, in milliseconds. */
const REMOTE_POLL_MS = 2_000;

/**
 * Which engine makes footage, from the environment. Without `TAPESTRY_MODEL_SERVER_URL` the app runs in practice mode
 * on the mock provider. With it, shots are made by the model server on your Mac (see `doc/readme/providers.md`,
 * "Models on a second computer"); the token comes from `TAPESTRY_MODEL_SERVER_TOKEN`, `TAPESTRY_MODEL_SERVER_CERT`
 * names the server's `cert.pem` (needed for https; the app then trusts only that certificate) and
 * `TAPESTRY_VIDEO_MODEL` may name a model (for example `minimax-h3-r2v`). Settings screens and the keychain come with
 * the provider work (plan 12); the token is never stored in a project.
 * @param env Environment variables.
 */
export function engineOptions(env: Record<string, string | undefined>): OpenOptions {
  const url = env['TAPESTRY_MODEL_SERVER_URL'];
  if (!url) return {};
  const token = env['TAPESTRY_MODEL_SERVER_TOKEN'] ?? '';
  const certFile = env['TAPESTRY_MODEL_SERVER_CERT'];
  const certificate = certFile ? readFileSync(certFile, 'utf8') : undefined;
  const registry = new ProviderRegistry();
  registry.register(mockProviderDefinition);
  registry.register(macProviderDefinition);
  const model = env['TAPESTRY_VIDEO_MODEL'];
  return {
    registry,
    providerId: 'mac',
    ...(model && { model }),
    queue: {
      configFor: (providerId) =>
        providerId === 'mac' ? { url, token, ...(certificate && { certificate }) } : {},
      pollIntervalMs: REMOTE_POLL_MS,
    },
  };
}
