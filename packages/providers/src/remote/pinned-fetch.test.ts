import { createServer } from 'node:https';
import type { Server } from 'node:https';
import type { AddressInfo } from 'node:net';
import { afterAll, expect, test } from 'vitest';
import {
  OTHER_SERVER_CERT,
  OTHER_SERVER_KEY,
  TEST_SERVER_CERT,
  TEST_SERVER_KEY,
} from '../testing/certificates';
import { pinnedFetch } from './pinned-fetch';

/** Servers to close after the tests. */
const servers: Server[] = [];

/**
 * Starts an HTTPS server that echoes the request.
 * @param key Its private key.
 * @param cert Its certificate.
 * @returns Its address and the headers it saw.
 */
async function echoServer(key: string, cert: string) {
  const seen: { authorization?: string | undefined } = {};
  const server = createServer({ key, cert }, (request, response) => {
    seen.authorization = request.headers.authorization;
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      response.writeHead(request.url === '/missing' ? 404 : 200, { 'x-method': request.method });
      response.end(Buffer.concat(chunks));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  servers.push(server);
  return { url: `https://127.0.0.1:${(server.address() as AddressInfo).port}`, seen };
}

afterAll(() => {
  for (const server of servers) server.close();
});

test('talks to the server whose certificate it trusts, whatever the host name', async () => {
  const { url } = await echoServer(TEST_SERVER_KEY, TEST_SERVER_CERT);
  const fetch = pinnedFetch(TEST_SERVER_CERT);
  const response = await fetch(`${url}/echo`, { method: 'POST', body: '{"a":1}' });
  expect(response.status).toBe(200);
  expect(response.headers.get('x-method')).toBe('POST');
  expect(await response.json()).toEqual({ a: 1 });
  expect((await fetch(`${url}/missing`)).status).toBe(404);
});

test('refuses any other server before sending the token', async () => {
  const { url, seen } = await echoServer(OTHER_SERVER_KEY, OTHER_SERVER_CERT);
  await expect(
    pinnedFetch(TEST_SERVER_CERT)(`${url}/echo`, { headers: { authorization: 'Bearer secret' } }),
  ).rejects.toThrow();
  expect(seen.authorization).toBeUndefined();
});

test('refuses plain http addresses', async () => {
  await expect(pinnedFetch(TEST_SERVER_CERT)('http://127.0.0.1:1/v1/health')).rejects.toThrow(
    /https/,
  );
});
