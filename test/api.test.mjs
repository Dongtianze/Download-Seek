import assert from 'node:assert/strict';
import test from 'node:test';
import { createApiHandler, API_PREFIX } from '../lib/api.js';
import { DownloadManager } from '../lib/download-manager.js';
import { closeServer, createHttpServer, listen, makeTempDir, removeDir, waitFor } from './helpers.mjs';

const silentLogger = { warn() {} };

test('serves snapshots, cancels unknown tasks, and clears finished records', async () => {
  const directory = await makeTempDir();
  const fileServer = createHttpServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/plain', 'content-length': '4' });
    response.end('done');
  });
  const fileOrigin = await listen(fileServer);
  const manager = new DownloadManager({ downloadDir: directory });
  const handler = createApiHandler(manager, { logger: silentLogger });
  const apiServer = createHttpServer((request, response) => {
    void handler(request, response, { principal: { kind: 'owner' } });
  });
  let apiOrigin;
  try {
    const task = manager.start(`${fileOrigin}/data.txt`);
    await waitFor(() => manager.snapshot().tasks.find(item => item.id === task.id)?.status === 'completed');
    apiOrigin = await listen(apiServer);

    const stateResponse = await fetch(`${apiOrigin}${API_PREFIX}/state`);
    assert.equal(stateResponse.status, 200);
    assert.match(stateResponse.headers.get('content-type') ?? '', /application\/json/);
    assert.equal(stateResponse.headers.get('cache-control'), 'no-store');
    const state = await stateResponse.json();
    assert.equal(state.tasks.length, 1);
    assert.equal(state.tasks[0].status, 'completed');
    assert.equal(state.activeCount, 0);
    assert.equal(state.finishedCount, 1);
    assert.equal(typeof state.seq, 'number');
    assert.equal(typeof state.instanceId, 'string');

    const missingResponse = await fetch(`${apiOrigin}${API_PREFIX}/cancel`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: 'missing' }),
    });
    assert.equal(missingResponse.status, 404);
    assert.equal((await missingResponse.json()).error.code, 'not_found');

    const clearResponse = await fetch(`${apiOrigin}${API_PREFIX}/clear`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    assert.equal(clearResponse.status, 200);
    assert.deepEqual((await clearResponse.json()).tasks, []);
    assert.equal(manager.snapshot().tasks.length, 0);

    const emptyState = await (await fetch(`${apiOrigin}${API_PREFIX}/state`)).json();
    assert.deepEqual(emptyState.tasks, []);
  } finally {
    await manager.dispose();
    if (apiOrigin !== undefined) await closeServer(apiServer);
    await closeServer(fileServer);
    await removeDir(directory);
  }
});

test('enforces the owner principal, methods, media type, JSON, and size limits', async () => {
  const directory = await makeTempDir();
  const manager = new DownloadManager({ downloadDir: directory });
  const ownerHandler = createApiHandler(manager, { logger: silentLogger });
  const ownerServer = createHttpServer((request, response) => {
    void ownerHandler(request, response, { principal: { kind: 'owner' } });
  });
  const foreignServer = createHttpServer((request, response) => {
    void ownerHandler(request, response, { principal: { kind: 'not-owner' } });
  });
  try {
    const ownerOrigin = await listen(ownerServer);
    const foreignOrigin = await listen(foreignServer);

    const foreign = await fetch(`${foreignOrigin}${API_PREFIX}/state`);
    assert.equal(foreign.status, 403);

    const anonServer = createHttpServer((request, response) => {
      void ownerHandler(request, response, undefined);
    });
    const anonOrigin = await listen(anonServer);
    try {
      assert.equal((await fetch(`${anonOrigin}${API_PREFIX}/state`)).status, 403);
    } finally {
      await closeServer(anonServer);
    }

    const wrongMethod = await fetch(`${ownerOrigin}${API_PREFIX}/state`, { method: 'POST' });
    assert.equal(wrongMethod.status, 405);
    assert.equal(wrongMethod.headers.get('allow'), 'GET');

    const wrongType = await fetch(`${ownerOrigin}${API_PREFIX}/cancel`, {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: '{}',
    });
    assert.equal(wrongType.status, 415);

    const badJson = await fetch(`${ownerOrigin}${API_PREFIX}/cancel`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{',
    });
    assert.equal(badJson.status, 400);
    assert.equal((await badJson.json()).error.code, 'invalid_json');

    const badShape = await fetch(`${ownerOrigin}${API_PREFIX}/cancel`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: 42 }),
    });
    assert.equal(badShape.status, 400);

    const oversize = await fetch(`${ownerOrigin}${API_PREFIX}/clear`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ padding: 'x'.repeat(20 * 1024) }),
    });
    assert.equal(oversize.status, 413);

    const unknownPath = await fetch(`${ownerOrigin}${API_PREFIX}/unknown`);
    assert.equal(unknownPath.status, 404);
    assert.equal((await unknownPath.json()).error.code, 'not_found');
  } finally {
    await manager.dispose();
    await closeServer(ownerServer);
    await closeServer(foreignServer);
    await removeDir(directory);
  }
});
