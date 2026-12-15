import assert from 'node:assert/strict';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import {
  DownloadManager,
  filenameFromContentDisposition,
  normalizeRequestedFilename,
  sanitizeFilename,
} from '../lib/download-manager.js';
import { closeServer, createHttpServer, listen, makeTempDir, removeDir, waitFor } from './helpers.mjs';

test('downloads a file, reports progress, and clears finished history', async () => {
  const directory = await makeTempDir();
  const payload = Buffer.alloc(256 * 1024, 0x61);
  const server = createHttpServer((_request, response) => {
    response.writeHead(200, {
      'content-type': 'application/octet-stream',
      'content-length': String(payload.length),
    });
    let offset = 0;
    const chunkSize = 16 * 1024;
    const send = () => {
      if (offset >= payload.length) {
        response.end();
        return;
      }
      response.write(payload.subarray(offset, offset + chunkSize));
      offset += chunkSize;
      setTimeout(send, 12);
    };
    send();
  });
  const origin = await listen(server);
  const manager = new DownloadManager({ downloadDir: directory });
  try {
    const initial = manager.start(`${origin}/files/hello.bin`);
    assert.ok(initial.status === 'queued' || initial.status === 'downloading');
    const snapshots = [];
    await waitFor(() => {
      const snapshot = manager.snapshot();
      snapshots.push(snapshot);
      const task = snapshot.tasks.find(item => item.id === initial.id);
      return task !== undefined && (task.status === 'completed' || task.status === 'failed');
    });
    const final = snapshots.at(-1).tasks.find(item => item.id === initial.id);
    assert.equal(final.status, 'completed');
    assert.equal(final.filename, 'hello.bin');
    assert.equal(final.bytes, payload.length);
    assert.equal(final.total, payload.length);
    assert.equal(final.progress, 1);
    assert.equal(final.error, null);
    assert.ok(snapshots.some(snapshot => snapshot.tasks.some(
      task => task.id === initial.id && task.status === 'downloading' && task.bytes > 0,
    )));
    assert.ok((await readFile(join(directory, 'hello.bin'))).equals(payload));
    assert.equal(manager.snapshot().activeCount, 0);
    assert.equal(manager.snapshot().finishedCount, 1);
    assert.equal(manager.clearFinished(), 1);
    assert.deepEqual(manager.snapshot().tasks, []);
  } finally {
    await manager.dispose();
    await closeServer(server);
    await removeDir(directory);
  }
});

test('runs at most maxConcurrent transfers and queues the rest', async () => {
  const directory = await makeTempDir();
  const server = createHttpServer((_request, response) => {
    setTimeout(() => {
      response.writeHead(200, { 'content-type': 'text/plain', 'content-length': '5' });
      response.end('hello');
    }, 100);
  });
  const origin = await listen(server);
  const manager = new DownloadManager({ downloadDir: directory, maxConcurrent: 1 });
  try {
    const first = manager.start(`${origin}/one.txt`);
    const second = manager.start(`${origin}/two.txt`);
    let maxActive = 0;
    let sawQueuedSecond = false;
    await waitFor(() => {
      const snapshot = manager.snapshot();
      maxActive = Math.max(maxActive, snapshot.tasks.filter(task => task.status === 'downloading').length);
      const queued = snapshot.tasks.find(task => task.id === second.id);
      if (queued?.status === 'queued') sawQueuedSecond = true;
      const terminal = [first.id, second.id].map(id => snapshot.tasks.find(task => task.id === id));
      return terminal.every(task => task?.status === 'completed');
    });
    assert.equal(maxActive, 1);
    assert.equal(sawQueuedSecond, true);
    assert.equal(await readFile(join(directory, 'one.txt'), 'utf8'), 'hello');
    assert.equal(await readFile(join(directory, 'two.txt'), 'utf8'), 'hello');
  } finally {
    await manager.dispose();
    await closeServer(server);
    await removeDir(directory);
  }
});

test('cancels an active transfer and removes its partial file', async () => {
  const directory = await makeTempDir();
  const total = 10 * 1024 * 1024;
  const server = createHttpServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': String(total) });
    const timer = setInterval(() => {
      if (!response.write(Buffer.alloc(32 * 1024, 0x62))) {
        // Backpressure is fine for this test; abort will close the response.
      }
    }, 15);
    response.on('close', () => clearInterval(timer));
  });
  const origin = await listen(server);
  const manager = new DownloadManager({ downloadDir: directory });
  try {
    const task = manager.start(`${origin}/endless.bin`);
    await waitFor(() => {
      const current = manager.snapshot().tasks.find(item => item.id === task.id);
      return current !== undefined && current.status === 'downloading' && current.bytes > 0;
    });
    const canceled = manager.cancel(task.id);
    assert.equal(canceled.status, 'canceled');
    await waitFor(async () => {
      const snapshot = manager.snapshot();
      const current = snapshot.tasks.find(item => item.id === task.id);
      return current?.status === 'canceled' && current.path === null && (await readdir(directory)).length === 0;
    });
    assert.equal(manager.snapshot().activeCount, 0);
  } finally {
    await manager.dispose();
    await closeServer(server);
    await removeDir(directory);
  }
});

test('names files from Content-Disposition and avoids overwrites', async () => {
  const directory = await makeTempDir();
  const server = createHttpServer((request, response) => {
    if (request.url === '/unicode') {
      response.writeHead(200, {
        'content-type': 'text/plain',
        'content-length': '6',
        'content-disposition': "attachment; filename*=UTF-8''%E6%B5%8B%E8%AF%95%E6%96%87%E4%BB%B6.txt",
      });
      response.end('unique');
      return;
    }
    if (request.url === '/duplicate') {
      response.writeHead(200, { 'content-type': 'text/plain', 'content-length': '3' });
      response.end('new');
      return;
    }
    response.writeHead(404);
    response.end('missing');
  });
  const origin = await listen(server);
  await writeFile(join(directory, 'report.txt'), 'old');
  const manager = new DownloadManager({ downloadDir: directory });
  try {
    const unicodeTask = manager.start(`${origin}/unicode`);
    const duplicateTask = manager.start(`${origin}/duplicate`, 'report.txt');
    await waitFor(() => {
      const snapshot = manager.snapshot();
      return [unicodeTask.id, duplicateTask.id].every(id => snapshot.tasks.find(task => task.id === id)?.status === 'completed');
    });
    const snapshot = manager.snapshot();
    assert.equal(snapshot.tasks.find(task => task.id === unicodeTask.id).filename, '测试文件.txt');
    assert.equal(snapshot.tasks.find(task => task.id === duplicateTask.id).filename, 'report (1).txt');
    assert.equal(await readFile(join(directory, '测试文件.txt'), 'utf8'), 'unique');
    assert.equal(await readFile(join(directory, 'report (1).txt'), 'utf8'), 'new');
    assert.equal(await readFile(join(directory, 'report.txt'), 'utf8'), 'old');
    assert.equal(manager.clearFinished(), 2);
  } finally {
    await manager.dispose();
    await closeServer(server);
    await removeDir(directory);
  }
});

test('reserves distinct names for concurrent downloads with the same filename', async () => {
  const directory = await makeTempDir();
  const server = createHttpServer((request, response) => {
    const body = request.url === '/first' ? 'first body' : 'second body';
    setTimeout(() => {
      response.writeHead(200, { 'content-type': 'text/plain', 'content-length': String(body.length) });
      response.end(body);
    }, 80);
  });
  const origin = await listen(server);
  const manager = new DownloadManager({ downloadDir: directory });
  try {
    const first = manager.start(`${origin}/first`, 'same.txt');
    const second = manager.start(`${origin}/second`, 'same.txt');
    assert.equal(first.requestedFilename, 'same.txt');
    assert.equal(second.requestedFilename, 'same.txt');
    await waitFor(() => {
      const snapshot = manager.snapshot();
      return [first.id, second.id].every(id => snapshot.tasks.find(task => task.id === id)?.status === 'completed');
    });
    const snapshot = manager.snapshot();
    const names = [first.id, second.id]
      .map(id => snapshot.tasks.find(task => task.id === id).filename)
      .sort();
    assert.deepEqual(names, ['same (1).txt', 'same.txt']);
    const bodies = await Promise.all([
      readFile(join(directory, 'same.txt'), 'utf8'),
      readFile(join(directory, 'same (1).txt'), 'utf8'),
    ]);
    assert.deepEqual(bodies.sort(), ['first body', 'second body']);
  } finally {
    await manager.dispose();
    await closeServer(server);
    await removeDir(directory);
  }
});

test('marks HTTP errors as failed without leaving files', async () => {
  const directory = await makeTempDir();
  const server = createHttpServer((_request, response) => {
    response.writeHead(404, { 'content-type': 'text/plain' });
    response.end('not found');
  });
  const origin = await listen(server);
  const manager = new DownloadManager({ downloadDir: directory });
  try {
    assert.throws(() => manager.start('ftp://example.com/file'), /http/i);
    assert.throws(() => manager.start(`${origin}/file`, '../evil.txt'), /path separators/);
    const task = manager.start(`${origin}/missing.txt`);
    await waitFor(() => {
      const current = manager.snapshot().tasks.find(item => item.id === task.id);
      return current !== undefined && current.status === 'failed';
    });
    const failed = manager.snapshot().tasks.find(item => item.id === task.id);
    assert.match(failed.error, /HTTP 404/);
    assert.equal(failed.path, null);
    assert.deepEqual(await readdir(directory), []);
  } finally {
    await manager.dispose();
    await closeServer(server);
    await removeDir(directory);
  }
});

test('dispose cancels active work and removes temporary files', async () => {
  const directory = await makeTempDir();
  const server = createHttpServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': String(10 * 1024 * 1024) });
    const timer = setInterval(() => {
      response.write(Buffer.alloc(32 * 1024, 0x63));
    }, 15);
    response.on('close', () => clearInterval(timer));
  });
  const origin = await listen(server);
  const manager = new DownloadManager({ downloadDir: directory });
  try {
    const task = manager.start(`${origin}/disposed.bin`);
    await waitFor(() => {
      const current = manager.snapshot().tasks.find(item => item.id === task.id);
      return current !== undefined && current.status === 'downloading' && current.bytes > 0;
    });
    await manager.dispose();
    assert.throws(() => manager.start(`${origin}/again.bin`), /stopped/);
    await waitFor(async () => (await readdir(directory)).length === 0);
    assert.equal(manager.snapshot().tasks.find(item => item.id === task.id).status, 'canceled');
  } finally {
    await closeServer(server);
    await removeDir(directory);
  }
});

test('filename helpers reject traversal and sanitize server-provided names', () => {
  assert.equal(sanitizeFilename('a<b>:c?.txt'), 'a_b__c_.txt');
  assert.equal(sanitizeFilename('CON.txt'), '_CON.txt');
  assert.equal(sanitizeFilename('  ..  '), '');
  assert.equal(normalizeRequestedFilename('normal name.bin'), 'normal name.bin');
  assert.throws(() => normalizeRequestedFilename('dir/file.txt'), /path separators/);
  assert.equal(filenameFromContentDisposition('attachment; filename="a b.txt"'), 'a b.txt');
  assert.equal(filenameFromContentDisposition("attachment; filename*=UTF-8''%E4%B8%AD%E6%96%87.bin"), '中文.bin');
  assert.equal(filenameFromContentDisposition('attachment; filename=plain.bin'), 'plain.bin');
  assert.equal(filenameFromContentDisposition(null), null);
});
