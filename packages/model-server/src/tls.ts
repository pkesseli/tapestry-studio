import { execFile } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { existsSync } from 'node:fs';
import { chmod, mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

/** How long a new certificate is valid, in days (ten years: it is trusted by pinning, not by expiry). */
const VALID_DAYS = 3650;

/** The server's HTTPS identity. */
export interface Certificate {
  /** Private key, PEM. Never leaves this computer. */
  key: string;
  /** Certificate, PEM. Copied to the computers that use the server. */
  cert: string;
  /** Where the certificate file is, to tell the user what to copy. */
  certFile: string;
  /** SHA-256 fingerprint, so the user can compare it on both computers. */
  fingerprint: string;
}

/**
 * Loads the server's self-signed certificate, making one with `openssl` on first start (no shell; key readable only by
 * you). Clients trust exactly this certificate (`pinnedFetch` in `@tapestry/providers`), so no certificate authority
 * or domain name is needed. Delete the folder to make a new one; every client then needs the new `cert.pem`.
 * @param dir Folder for `key.pem` and `cert.pem`.
 * @throws {Error} When `openssl` is missing or fails.
 */
export async function loadCertificate(dir: string): Promise<Certificate> {
  const keyFile = join(dir, 'key.pem');
  const certFile = join(dir, 'cert.pem');
  if (!existsSync(keyFile) || !existsSync(certFile)) {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await promisify(execFile)('openssl', [
      'req',
      '-x509',
      '-newkey',
      'ec',
      '-pkeyopt',
      'ec_paramgen_curve:prime256v1',
      '-nodes',
      '-days',
      String(VALID_DAYS),
      '-subj',
      '/CN=Tapestry model server',
      '-keyout',
      keyFile,
      '-out',
      certFile,
    ]);
    await chmod(keyFile, 0o600);
  }
  const cert = await readFile(certFile, 'utf8');
  return {
    key: await readFile(keyFile, 'utf8'),
    cert,
    certFile,
    fingerprint: new X509Certificate(cert).fingerprint256,
  };
}
