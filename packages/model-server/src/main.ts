import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir, hostname } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { JobBoard } from './board';
import { fakeRunner } from './fake';
import { createModelServer } from './http';
import { macRunners } from './models';
import { loadCertificate } from './tls';

/** Root of the repository (this file is in `packages/model-server/src`). */
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const HELP = `The Tapestry model server: runs models on this computer for the app on another one.

  pnpm model-server [options]

  --fake            Make placeholder media instead of running models (to test the connection)
  --http            Plain HTTP instead of HTTPS, only on this computer unless --host says otherwise
  --host <address>  Address to listen on (default: every network of this computer; 127.0.0.1 with --http)
  --port <number>   Port (default 8765)
  --data <folder>   Jobs, outputs and the token file (default ~/.tapestry-server)
  --models <folder> Model installs (default ~/tapestry-spikes)

The token comes from TAPESTRY_SERVER_TOKEN, or is made on first start and kept in <data>/token.
HTTPS uses a self-signed certificate made on first start in <data>/tls; copy its cert.pem, with the token, to the
computer that uses the server.`;

/**
 * Reads the server token, creating a random one (readable only by you) on first start.
 * @param file Token file.
 */
async function loadToken(file: string): Promise<string> {
  const fromEnv = process.env['TAPESTRY_SERVER_TOKEN'];
  if (fromEnv) return fromEnv;
  if (!existsSync(file)) {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, `${randomBytes(24).toString('hex')}\n`, { mode: 0o600 });
    await chmod(file, 0o600);
  }
  return (await readFile(file, 'utf8')).trim();
}

const { values } = parseArgs({
  options: {
    fake: { type: 'boolean', default: false },
    http: { type: 'boolean', default: false },
    host: { type: 'string' },
    port: { type: 'string', default: '8765' },
    data: { type: 'string', default: join(homedir(), '.tapestry-server') },
    models: { type: 'string', default: join(homedir(), 'tapestry-spikes') },
    help: { type: 'boolean', default: false },
  },
});

if (values.help) {
  console.log(HELP);
  process.exit(0);
}

const runners = values.fake
  ? (['video', 'image', 'speech', 'music'] as const).map((capability) =>
      fakeRunner(capability, { delayMs: 1000 }),
    )
  : macRunners({ models: values.models, repo: REPO });
const board = await JobBoard.open({
  dir: values.data,
  runners,
  caffeinate: process.platform === 'darwin' && !values.fake,
});
const tokenFile = join(values.data, 'token');
const certificate = values.http ? undefined : await loadCertificate(join(values.data, 'tls'));
const host = values.host ?? (values.http ? '127.0.0.1' : '0.0.0.0');
const server = createModelServer(board, await loadToken(tokenFile), certificate);
server.listen(Number(values.port), host, () => {
  const shown = host === '0.0.0.0' ? hostname() : host;
  console.log(
    `Model server on ${values.http ? 'http' : 'https'}://${shown}:${values.port}${values.fake ? ' (FAKE models)' : ''}`,
  );
  if (certificate) {
    console.log(`Certificate: ${certificate.certFile}`);
    console.log(`  SHA-256 ${certificate.fingerprint}`);
  }
  console.log(
    process.env['TAPESTRY_SERVER_TOKEN']
      ? 'Token: from TAPESTRY_SERVER_TOKEN'
      : `Token: in ${tokenFile}`,
  );
  for (const r of board.health())
    console.log(
      `  ${r.available ? 'ready  ' : 'missing'} ${r.id}${r.reason ? `  (${r.reason})` : ''}`,
    );
});
