import { Agent, request } from 'node:https';
import type { IncomingHttpHeaders } from 'node:http';
import type { Fetch } from './remote-provider';

/** Statuses whose responses cannot carry a body. */
const NO_BODY = new Set([101, 204, 205, 304]);

/**
 * Turns Node's response headers into fetch headers.
 * @param raw Headers as Node gives them.
 */
function toHeaders(raw: IncomingHttpHeaders): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(raw)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
      headers.append(name, item);
    }
  }
  return headers;
}

/**
 * A `fetch` for HTTPS that trusts exactly one certificate: the model server's self-signed one (made on the Mac on first
 * start, copied to the laptop by the user). No other certificate is accepted, not even one from a public authority, so
 * the token cannot reach anyone else. The host name is not checked, because the server is reached by changing names
 * (`<name>.local`, an IP address) and the pinned certificate already proves which computer answers.
 *
 * Supports what the remote provider sends: a method, headers and a string body. The whole response is read into memory.
 * @param certificate The server's certificate in PEM form.
 */
export function pinnedFetch(certificate: string): Fetch {
  const agent = new Agent({
    ca: certificate,
    checkServerIdentity: () => undefined,
    keepAlive: true,
  });
  return (input, init = {}) =>
    new Promise<Response>((resolve, reject) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.protocol !== 'https:') {
        reject(
          new Error(`A server certificate only works with https:// addresses, not ${url.protocol}`),
        );
        return;
      }
      const headers = Object.fromEntries(new Headers(init.headers).entries());
      const outgoing = request(
        url,
        { method: init.method ?? 'GET', headers, agent },
        (incoming) => {
          const chunks: Buffer[] = [];
          incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
          incoming.on('error', reject);
          incoming.on('end', () => {
            const status = incoming.statusCode ?? 500;
            resolve(
              new Response(NO_BODY.has(status) ? null : Buffer.concat(chunks), {
                status,
                statusText: incoming.statusMessage ?? '',
                headers: toHeaders(incoming.headers),
              }),
            );
          });
        },
      );
      outgoing.on('error', reject);
      init.signal?.addEventListener('abort', () => outgoing.destroy(new Error('aborted')));
      if (typeof init.body === 'string') outgoing.write(init.body);
      else if (init.body != null) {
        outgoing.destroy();
        reject(new Error('pinnedFetch sends only string bodies'));
        return;
      }
      outgoing.end();
    });
}
