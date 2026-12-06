import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MemoryFs } from '@tapestry/core';
import type { Capability, GenerationRequest } from '@tapestry/core';
import {
  ProviderError,
  ProviderRegistry,
  createRemoteProvider,
  macProviderDefinition,
  serverHealth,
} from '@tapestry/providers';
import type { Provider, PollResult } from '@tapestry/providers';
import { CONTRACT_CHECKS, TEST_SERVER_CERT, TEST_SERVER_KEY } from '@tapestry/providers/testing';
import type { ContractFixture } from '@tapestry/providers/testing';
import { JobQueue } from '@tapestry/queue';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { Server as HttpsServer } from 'node:https';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { JobBoard } from './board';
import { fakeRunner } from './fake';
import { createModelServer } from './http';
import { macRunners } from './models';
import { loadCertificate } from './tls';
import type { Runner } from './runner';

/** Token used by the test servers. */
const TOKEN = 'test-token-0123456789';

/** Servers to close after the tests. */
const servers: (Server | HttpsServer)[] = [];

/**
 * Starts a model server on a random port.
 * @param runners The models it offers.
 * @param dir Data folder (a new one by default).
 */
async function serve(runners: Runner[], dir = mkdtempSync(join(tmpdir(), 'model-server-'))) {
  const board = await JobBoard.open({ dir, runners });
  const server = createModelServer(board, TOKEN);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  servers.push(server);
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { board, url, dir, config: { url, token: TOKEN } };
}

/** Fake models for every capability. */
const fakes = (delayMs = 20): Runner[] =>
  (['video', 'image', 'speech', 'music'] as const).map((c) => fakeRunner(c, { delayMs }));

afterAll(() => {
  for (const server of servers) {
    server.closeAllConnections();
    server.close();
  }
});

/**
 * A request for the mac provider.
 * @param capability What to make.
 * @param extra Fields to change.
 */
const request = (
  capability: Capability,
  extra: Partial<GenerationRequest> = {},
): GenerationRequest => ({
  capability,
  provider: { providerId: 'mac' },
  prompt: 'a harbor at night',
  references: [],
  audioInputs: [],
  durationSeconds: 3,
  seed: 4,
  extras: {},
  ...extra,
});

/** A reader for requests that send no files. */
const noFiles = () => Promise.reject(new Error('no files expected'));

/**
 * Polls until a job is over.
 * @param provider Provider that owns it.
 * @param ref Reference.
 */
async function settle(provider: Provider, ref: string): Promise<PollResult> {
  for (;;) {
    const result = await provider.poll(ref);
    if (result.status !== 'pending' && result.status !== 'running') return result;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

/** A provider whose polls wait a moment, since the contract suite polls in a tight loop. */
const patient = (provider: Provider): Provider => ({
  ...provider,
  poll: async (ref) => {
    await new Promise((resolve) => setTimeout(resolve, 40));
    return provider.poll(ref);
  },
});

describe('provider contract: the mac provider against a real server with fake models', () => {
  let quick: Awaited<ReturnType<typeof serve>>;
  let slow: Awaited<ReturnType<typeof serve>>;
  beforeAll(async () => {
    quick = await serve(fakes(10));
    slow = await serve(fakes(20_000));
  });
  const fixture: ContractFixture = {
    create: () => patient(createRemoteProvider(quick.config)),
    createSlow: () => patient(createRemoteProvider(slow.config)),
    restart: () => patient(createRemoteProvider(quick.config)),
    request: (capability) => request(capability),
    overLimitRequest: () => request('video', { durationSeconds: 60 }),
  };
  for (const check of CONTRACT_CHECKS) {
    test.skipIf(check.applies?.(fixture) === false)(check.name, () => check.run(fixture));
  }
});

test('a queue job on the mac provider runs on the server and stores the result in the project', async () => {
  const server = await serve(fakes());
  const registry = new ProviderRegistry();
  registry.register(macProviderDefinition);
  const fs = new MemoryFs();
  const queue = await JobQueue.open({
    fs,
    registry,
    configFor: () => server.config,
    pollIntervalMs: 20,
  });
  const job = await queue.createDraft(request('video', { quality: 'draft' }));
  expect(job.estimate?.notes).toMatch(/your own Mac/);
  await queue.approve(job.id);
  await queue.runUntilIdle();
  const done = queue.get(job.id);
  expect(done?.state).toBe('rendered');
  const artifact = await queue.artifacts.load(done?.artifactIds[0] as never);
  expect(artifact?.provenance).toMatchObject({ providerId: 'mac', model: 'fake-video', seed: 4 });
  expect(Object.keys(fs.files()).some((p) => p.endsWith('/clip.mp4'))).toBe(true);
});

test('reference pictures travel with the job and are saved on the server', async () => {
  const server = await serve(fakes());
  const provider = createRemoteProvider(server.config);
  const ref = await provider.submit(
    request('video', {
      references: [{ path: 'entities/maria/face.png', mediaType: 'image', role: 'face' }],
    }),
    { idempotencyKey: 'with-refs', readFile: () => Promise.resolve(new Uint8Array([7, 8, 9])) },
  );
  await settle(provider, ref);
  const saved = readdirSync(join(server.dir, 'jobs', ref, 'inputs'));
  expect(saved).toEqual(['0.png']);
  expect(readFileSync(join(server.dir, 'jobs', ref, 'inputs', '0.png'))).toEqual(
    Buffer.from([7, 8, 9]),
  );
});

test('a wrong token is refused permanently, and an unreachable server is worth retrying', async () => {
  const server = await serve(fakes());
  const wrong = createRemoteProvider({ url: server.url, token: 'not-the-token-000000' });
  const refused = await wrong.poll('x').catch((e: unknown) => e);
  expect(refused).toBeInstanceOf(ProviderError);
  expect(refused).toMatchObject({ retryable: false });
  await expect(serverHealth({ url: server.url, token: 'nope' })).rejects.toThrow(/token/);

  const gone = createRemoteProvider({ url: 'http://127.0.0.1:1', token: TOKEN });
  const unreachable = await gone.poll('x').catch((e: unknown) => e);
  expect(unreachable).toMatchObject({ retryable: true });
  expect((unreachable as Error).message).toMatch(/Is it running/);
});

test('unknown addresses, bad bodies and invented outputs are refused', async () => {
  const server = await serve(fakes());
  const headers = { authorization: `Bearer ${TOKEN}` };
  expect((await fetch(`${server.url}/nothing`, { headers })).status).toBe(404);
  expect(
    (await fetch(`${server.url}/v1/jobs`, { method: 'POST', headers, body: '{' })).status,
  ).toBe(400);
  expect(
    (await fetch(`${server.url}/v1/jobs`, { method: 'POST', headers, body: '{}' })).status,
  ).toBe(400);
  const provider = createRemoteProvider(server.config);
  const ref = await provider.submit(request('image'), { idempotencyKey: 'o', readFile: noFiles });
  await settle(provider, ref);
  expect((await fetch(`${server.url}/v1/jobs/${ref}/outputs/job.json`, { headers })).status).toBe(
    404,
  );
  expect(
    (await fetch(`${server.url}/v1/jobs/${ref}/outputs/..%2Fjob.json`, { headers })).status,
  ).toBe(404);
});

test('a failing model is reported with its reason', async () => {
  const server = await serve(fakes());
  const provider = createRemoteProvider(server.config);
  const ref = await provider.submit(request('video', { prompt: '[fail] please' }), {
    idempotencyKey: 'bad',
    readFile: noFiles,
  });
  const result = await settle(provider, ref);
  expect(result).toMatchObject({ status: 'failed', error: { retryable: false } });
  expect(result.status === 'failed' && result.error.message).toMatch(/code 3.*simulated failure/);
});

test('finished work survives a server restart, and work cut off by one is retried', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'model-server-'));
  const first = await serve(fakes(), dir);
  const a = createRemoteProvider(first.config);
  const done = await a.submit(request('image'), { idempotencyKey: 'done', readFile: noFiles });
  await settle(a, done);

  // A job caught in the middle by a crash: its record on disk still says "running".
  const busy = await serve(fakes(60_000));
  const b = createRemoteProvider(busy.config);
  const cut = await b.submit(request('video'), { idempotencyKey: 'cut', readFile: noFiles });
  const record = () => JSON.parse(readFileSync(join(busy.dir, 'jobs', cut, 'job.json'), 'utf8'));
  await expect.poll(() => record().view.status).toBe('running');
  cpSync(join(busy.dir, 'jobs', cut, 'job.json'), join(dir, 'jobs', cut, 'job.json'), {
    recursive: true,
  });
  await busy.board.cancel(cut);

  const after = await serve(fakes(), dir);
  const c = createRemoteProvider(after.config);
  expect((await settle(c, done)).status).toBe('succeeded');
  expect(await c.poll(cut)).toMatchObject({ status: 'failed', error: { retryable: true } });
  // Sending the same job again runs it again.
  expect(await c.submit(request('video'), { idempotencyKey: 'cut', readFile: noFiles })).toBe(cut);
  expect((await settle(c, cut)).status).toBe('succeeded');
});

test('a model that is not installed is refused with the missing path', async () => {
  const server = await serve(macRunners({ models: join(tmpdir(), 'nowhere'), repo: tmpdir() }));
  const provider = createRemoteProvider(server.config);
  const error = await provider
    .submit(request('video'), { idempotencyKey: 'missing', readFile: noFiles })
    .catch((e: unknown) => e);
  expect(error).toMatchObject({ retryable: false });
  expect((error as Error).message).toMatch(/ltx-final is not ready. Not installed:/);
  const health = await serverHealth(server.config);
  expect(health.runners.every((r) => !r.available)).toBe(true);
});

test('the server refuses to start with a short token', async () => {
  const board = await JobBoard.open({
    dir: mkdtempSync(join(tmpdir(), 'model-server-')),
    runners: [],
  });
  expect(() => createModelServer(board, 'short')).toThrow(/16 characters/);
});

test('over HTTPS the provider works only with the server certificate', async () => {
  const board = await JobBoard.open({
    dir: mkdtempSync(join(tmpdir(), 'model-server-')),
    runners: fakes(),
  });
  const server = createModelServer(board, TOKEN, { key: TEST_SERVER_KEY, cert: TEST_SERVER_CERT });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  servers.push(server);
  const url = `https://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const health = await serverHealth({ url, token: TOKEN, certificate: TEST_SERVER_CERT });
  expect(health.runners.map((r) => r.capability)).toContain('video');
  await expect(serverHealth({ url, token: TOKEN })).rejects.toThrow(ProviderError);
});

test.skipIf(process.platform === 'win32')(
  'the server makes its certificate once and keeps it',
  async () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'model-server-')), 'tls');
    const first = await loadCertificate(dir);
    expect(existsSync(join(dir, 'key.pem'))).toBe(true);
    expect(first.cert).toContain('BEGIN CERTIFICATE');
    expect((await loadCertificate(dir)).fingerprint).toBe(first.fingerprint);
  },
);
