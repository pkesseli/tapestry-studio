import { timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import type { Server as HttpsServer } from 'node:https';
import { API_VERSION } from '@tapestry/providers';
import { Refusal } from './board';
import type { JobBoard } from './board';

/** Largest request body accepted (reference pictures and audio are sent inline). */
const MAX_BODY_BYTES = 64 * 1024 * 1024;

/**
 * Whether the request carries the right token, compared without leaking how much of it matched.
 * @param header The `Authorization` header.
 * @param token The server's token.
 */
function authorised(header: string | undefined, token: string): boolean {
  const given = Buffer.from(header ?? '');
  const wanted = Buffer.from(`Bearer ${token}`);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

/**
 * Reads a request body, refusing anything too large.
 * @param request The request.
 * @throws {Refusal} When the body is over the limit.
 */
async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Refusal(413, 'The request is too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * Sends a JSON answer.
 * @param response The response.
 * @param status HTTP status.
 * @param body Value to send.
 */
function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  response.end(JSON.stringify(body));
}

/**
 * The model server's HTTP interface (protocol in `@tapestry/providers`, `remote/protocol.ts`). Every call needs the
 * token. With `tls` it speaks HTTPS, so the token and the media are encrypted on your home network; without, plain
 * HTTP, only for this computer and tests. Either way it is meant for your own network, never the internet.
 * @param board The job list.
 * @param token Secret every call must present.
 * @param tls Private key and certificate (PEM) for HTTPS.
 */
export function createModelServer(
  board: JobBoard,
  token: string,
  tls?: { key: string; cert: string },
): Server | HttpsServer {
  if (token.length < 16) throw new Error('The server token must be at least 16 characters');
  const handle = (request: IncomingMessage, response: ServerResponse): void => {
    void (async () => {
      try {
        if (!authorised(request.headers.authorization, token)) {
          return send(response, 401, { error: 'wrong or missing token' });
        }
        const path = new URL(request.url ?? '/', 'http://server').pathname;
        const method = request.method ?? 'GET';
        if (path === '/v1/health' && method === 'GET') {
          return send(response, 200, {
            ok: true,
            apiVersion: API_VERSION,
            runners: board.health(),
          });
        }
        if (path === '/v1/jobs' && method === 'POST') {
          let body: unknown;
          try {
            body = JSON.parse(await readBody(request));
          } catch (error) {
            if (error instanceof Refusal) throw error;
            throw new Refusal(400, 'The body is not valid JSON');
          }
          return send(response, 200, await board.submit(body));
        }
        const job = /^\/v1\/jobs\/([A-Za-z0-9_-]+)$/.exec(path);
        if (job?.[1] && method === 'GET') return send(response, 200, board.view(job[1]));
        if (job?.[1] && method === 'DELETE') return send(response, 200, await board.cancel(job[1]));
        const output = /^\/v1\/jobs\/([A-Za-z0-9_-]+)\/outputs\/([A-Za-z0-9._-]+)$/.exec(path);
        if (output?.[1] && output[2] && method === 'GET') {
          const file = await board.output(output[1], output[2]);
          const { size } = await stat(file);
          response.writeHead(200, {
            'content-type': 'application/octet-stream',
            'content-length': size,
          });
          createReadStream(file).pipe(response);
          return;
        }
        return send(response, 404, { error: 'unknown address' });
      } catch (error) {
        if (error instanceof Refusal) return send(response, error.status, { error: error.message });
        console.error(error);
        return send(response, 500, { error: 'the server failed; see its terminal' });
      }
    })();
  };
  return tls ? createHttpsServer(tls, handle) : createServer(handle);
}
