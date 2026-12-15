import http from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function makeTempDir(prefix = 'download-seek-') {
  return mkdtemp(join(tmpdir(), prefix));
}

export async function removeDir(directory) {
  await rm(directory, { recursive: true, force: true });
}

export async function listen(server) {
  await new Promise((resolve, reject) => {
    const onError = (error) => reject(error);
    server.once('error', onError);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', onError);
      resolve();
    });
  });
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('server did not bind a TCP port');
  return `http://127.0.0.1:${address.port}`;
}

export async function closeServer(server) {
  await new Promise((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections?.();
  });
}

export async function waitFor(check, { timeout = 6000, interval = 10 } = {}) {
  const started = Date.now();
  for (;;) {
    const result = await check();
    if (result) return result;
    if (Date.now() - started > timeout) throw new Error('timed out waiting for condition');
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
}

export function createHttpServer(handler) {
  return http.createServer(handler);
}
