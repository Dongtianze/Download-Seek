/**
 * In-memory background download engine for DownloadSeek.
 *
 * The manager deliberately uses only Node built-ins so it can be exercised
 * outside a running Harness. The DSH entry in ../index.js owns wiring; this
 * module owns transfer lifecycle, files, and serializable snapshots.
 */
import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { access, mkdir, rename, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, extname, join, resolve } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const TERMINAL_STATUSES = new Set(['completed', 'failed', 'canceled']);
const ACTIVE_STATUSES = new Set(['queued', 'downloading']);
const USER_AGENT = 'DownloadSeek/0.1.0 (DeepSeek Harness plugin)';

/** Default destination when the user has not configured one. */
export function defaultDownloadDir() {
  return join(homedir(), 'Downloads', 'DownloadSeek');
}

/**
 * Normalize a configured destination. A leading `~` expands to the user's
 * home; other values resolve through Node's normal path rules.
 * @param {unknown} input
 * @returns {string}
 */
export function resolveDownloadDir(input) {
  let value = typeof input === 'string' && input.trim() !== '' ? input.trim() : defaultDownloadDir();
  if (value === '~') value = homedir();
  else if (value.startsWith('~/') || value.startsWith('~\\')) value = join(homedir(), value.slice(2));
  return resolve(value);
}

function boundedInteger(value, fallback, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(number)));
}

/**
 * Make an arbitrary label safe as one file name on Windows and POSIX.
 * Path separators and control characters are removed rather than trusted.
 * @param {unknown} input
 * @param {string} fallback
 * @returns {string}
 */
export function sanitizeFilename(input, fallback = '') {
  let name = typeof input === 'string' ? input : '';
  name = name.replace(/[\u0000-\u001f\u007f]/g, '');
  name = name.replace(/[<>:"/\\|?*]/g, '_');
  name = name.trim().replace(/[. ]+$/g, '');
  if (name === '.' || name === '..') name = '';
  if (name !== '') {
    const stem = name.split('.', 1)[0];
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(stem)) name = `_${name}`;
    if (name.length > 180) {
      const extension = extname(name);
      const suffix = extension !== '' && extension.length <= 24 ? extension : '';
      name = `${name.slice(0, 180 - suffix.length)}${suffix}`;
      name = name.trim().replace(/[. ]+$/g, '');
    }
  }
  return name !== '' ? name : fallback;
}

/**
 * Validate an explicitly requested file name. Unlike a server-provided name,
 * a requested path is refused instead of silently rewritten.
 * @param {unknown} input
 * @returns {string|null}
 */
export function normalizeRequestedFilename(input) {
  if (input === undefined || input === null) return null;
  if (typeof input !== 'string') throw new Error('filename must be a string');
  const trimmed = input.trim();
  if (trimmed === '') return null;
  if (/[\\/]/.test(trimmed)) throw new Error('filename must be a single file name without path separators');
  if (trimmed === '.' || trimmed === '..') throw new Error('filename must not be "." or ".."');
  const clean = sanitizeFilename(trimmed);
  if (clean === '') throw new Error('filename is empty after removing invalid characters');
  return clean;
}

/**
 * Validate and canonicalize a download URL. Only HTTP(S) is supported.
 * @param {unknown} input
 * @returns {string}
 */
export function parseHttpUrl(input) {
  if (typeof input !== 'string' || input.trim() === '') throw new Error('url must be a non-empty string');
  let parsed;
  try {
    parsed = new URL(input.trim());
  } catch {
    throw new Error('url must be a valid absolute URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('url must use http:// or https://');
  }
  return parsed.href;
}

/**
 * Extract a filename from a Content-Disposition header, preferring RFC 5987
 * `filename*` when present.
 * @param {string|null|undefined} header
 * @returns {string|null}
 */
export function filenameFromContentDisposition(header) {
  if (typeof header !== 'string' || header === '') return null;
  const extended = /filename\*\s*=\s*([^;]+)/i.exec(header);
  if (extended !== null) {
    let value = extended[1].trim();
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    const separator = value.indexOf("''");
    if (separator >= 0) value = value.slice(separator + 2);
    try {
      return decodeURIComponent(value);
    } catch {
      // Fall through to the ordinary parameter.
    }
  }
  const quoted = /filename\s*=\s*"((?:\\.|[^"\\])*)"/i.exec(header);
  if (quoted !== null) return quoted[1].replace(/\\(.)/g, '$1');
  const bare = /filename\s*=\s*([^;]+)/i.exec(header);
  if (bare !== null) return bare[1].trim();
  return null;
}

function filenameFromUrl(value) {
  try {
    const segment = new URL(value).pathname.split('/').filter(Boolean).pop() ?? '';
    let decoded = segment;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      // Keep the encoded segment when it is not valid percent-encoding.
    }
    return sanitizeFilename(decoded);
  } catch {
    return '';
  }
}

function parseContentLength(header) {
  if (typeof header !== 'string' || !/^\d+$/.test(header.trim())) return null;
  const length = Number(header.trim());
  return Number.isSafeInteger(length) ? length : null;
}

function normalizeError(error) {
  if (error instanceof Error) {
    const cause = error.cause;
    const detail = cause !== null && typeof cause === 'object'
      ? (typeof cause.code === 'string' ? cause.code : typeof cause.message === 'string' ? cause.message : '')
      : '';
    if (error.message === 'fetch failed' && detail !== '') return `fetch failed: ${detail}`;
    return error.message === '' ? String(error) : error.message;
  }
  return String(error);
}

async function pathExists(target) {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

async function uniquePath(directory, filename, reserved) {
  const extension = extname(filename);
  const stem = extension === '' ? filename : filename.slice(0, -extension.length);
  for (let index = 0; index < 10000; index += 1) {
    const candidate = join(directory, index === 0 ? filename : `${stem} (${index})${extension}`);
    if (reserved.has(candidate)) continue;
    if (await pathExists(candidate)) continue;
    if (reserved.has(candidate)) continue;
    // Reserve before returning so two asynchronous transfers that checked the
    // same name cannot both rename onto it.
    reserved.add(candidate);
    return candidate;
  }
  throw new Error('too many files with the same name');
}

function speedOf(task, now) {
  const cutoff = now - 5000;
  let first = null;
  let last = null;
  for (let index = task.samples.length - 1; index >= 0; index -= 1) {
    const sample = task.samples[index];
    if (sample.at < cutoff) break;
    if (last === null) last = sample;
    first = sample;
  }
  if (first !== null && last !== null && last.at > first.at) {
    const elapsed = (last.at - first.at) / 1000;
    if (elapsed >= 0.25) return (last.bytes - first.bytes) / elapsed;
  }
  const startedAt = task.startedAt ?? task.createdAt;
  const elapsed = (now - startedAt) / 1000;
  if (elapsed >= 0.5 && task.bytes > 0) return task.bytes / elapsed;
  return null;
}

/**
 * One download task collection with a bounded queue and in-memory history.
 */
export class DownloadManager {
  /**
   * @param {{downloadDir?: string, maxConcurrent?: number, historyLimit?: number, stallTimeoutMs?: number}} [options]
   */
  constructor(options = {}) {
    this.downloadDir = resolveDownloadDir(options.downloadDir);
    this.maxConcurrent = boundedInteger(options.maxConcurrent, 3, 1, 8);
    this.historyLimit = boundedInteger(options.historyLimit, 20, 0, 100);
    this.stallTimeoutMs = boundedInteger(options.stallTimeoutMs, 120000, 5000, 3600000);
    this.instanceId = randomUUID();
    this.snapshotSeq = 0;
    this.tasks = new Map();
    this.queue = [];
    this.reservedPaths = new Set();
    this.activeRuns = new Set();
    this.disposal = null;
    this.disposed = false;
  }

  /**
   * Queue one download and return its initial public state immediately.
   * @param {string} url
   * @param {string|undefined|null} [filename]
   * @returns {object}
   */
  start(url, filename) {
    if (this.disposed) throw new Error('download manager is stopped');
    const normalizedUrl = parseHttpUrl(url);
    const requestedFilename = normalizeRequestedFilename(filename);
    const now = Date.now();
    const task = {
      id: randomUUID(),
      url: normalizedUrl,
      finalUrl: null,
      requestedFilename,
      filename: null,
      path: null,
      partPath: null,
      reservedPath: null,
      status: 'queued',
      bytes: 0,
      total: null,
      createdAt: now,
      startedAt: null,
      finishedAt: null,
      error: null,
      controller: null,
      cancelRequested: false,
      timedOut: false,
      lastDataAt: now,
      samples: [],
    };
    this.tasks.set(task.id, task);
    this.queue.push(task.id);
    this._pump();
    return this._publicTask(task, Date.now());
  }

  /**
   * Cancel a queued or active task. Terminal tasks are left unchanged.
   * @param {string} id
   * @returns {object|null} the task after the request, or null when unknown
   */
  cancel(id) {
    const task = this.tasks.get(String(id));
    if (task === undefined) return null;
    if (!TERMINAL_STATUSES.has(task.status)) {
      task.cancelRequested = true;
      task.status = 'canceled';
      task.finishedAt = Date.now();
      task.error = null;
      task.controller?.abort();
    }
    return this._publicTask(task, Date.now());
  }

  /**
   * Remove every finished task from the in-memory history.
   * @returns {number} number of removed records
   */
  clearFinished() {
    let removed = 0;
    for (const [id, task] of [...this.tasks.entries()]) {
      if (!TERMINAL_STATUSES.has(task.status)) continue;
      this.tasks.delete(id);
      removed += 1;
    }
    return removed;
  }

  /**
   * Serializable current state. Every call advances the ordering sequence so
   * a Client can discard a slower, older poll that resolves after a mutation.
   * @returns {object}
   */
  snapshot() {
    const now = Date.now();
    const all = [...this.tasks.values()];
    const active = all.filter(task => ACTIVE_STATUSES.has(task.status))
      .sort((left, right) => left.createdAt - right.createdAt);
    const finished = all.filter(task => TERMINAL_STATUSES.has(task.status))
      .sort((left, right) => (right.finishedAt ?? 0) - (left.finishedAt ?? 0));
    this.snapshotSeq += 1;
    return {
      instanceId: this.instanceId,
      seq: this.snapshotSeq,
      tasks: [...active, ...finished].map(task => this._publicTask(task, now)),
      activeCount: active.length,
      finishedCount: finished.length,
      downloadDir: this.downloadDir,
    };
  }

  /**
   * Stop all work owned by this manager. Aborts every active transfer and
   * resolves after their temporary files have been cleaned up, so a plugin
   * unload can await it.
   * @returns {Promise<void>}
   */
  dispose() {
    if (this.disposal !== null) return this.disposal;
    this.disposed = true;
    const now = Date.now();
    for (const task of this.tasks.values()) {
      if (TERMINAL_STATUSES.has(task.status)) continue;
      task.cancelRequested = true;
      task.status = 'canceled';
      task.finishedAt = task.finishedAt ?? now;
      task.error = null;
      task.path = null;
      task.controller?.abort();
    }
    this.queue.length = 0;
    this.disposal = Promise.allSettled([...this.activeRuns]).then(() => undefined);
    return this.disposal;
  }

  _publicTask(task, now) {
    let total = task.total;
    let progress = null;
    if (task.status === 'completed') {
      progress = 1;
      total = task.bytes;
    } else if (total !== null) {
      progress = total > 0 ? Math.min(1, task.bytes / total) : 1;
    }
    let speed = null;
    let etaSeconds = null;
    if (task.status === 'downloading') {
      speed = speedOf(task, now);
      if (total !== null && speed !== null && speed > 0 && task.bytes <= total) {
        etaSeconds = Math.max(0, Math.ceil((total - task.bytes) / speed));
      }
    }
    return {
      id: task.id,
      url: task.url,
      finalUrl: task.finalUrl,
      filename: task.filename,
      requestedFilename: task.requestedFilename,
      path: task.path,
      status: task.status,
      bytes: task.bytes,
      total,
      progress,
      speed: speed !== null && Number.isFinite(speed) && speed >= 0 ? Math.round(speed) : null,
      etaSeconds,
      createdAt: task.createdAt,
      startedAt: task.startedAt,
      finishedAt: task.finishedAt,
      error: task.error,
    };
  }

  _pump() {
    if (this.disposed) return;
    let active = 0;
    for (const task of this.tasks.values()) {
      if (task.status === 'downloading') active += 1;
    }
    while (active < this.maxConcurrent && this.queue.length > 0) {
      const id = this.queue.shift();
      const task = this.tasks.get(id);
      if (task === undefined || task.status !== 'queued') continue;
      task.status = 'downloading';
      task.startedAt = task.startedAt ?? Date.now();
      task.lastDataAt = Date.now();
      active += 1;
      const run = this._run(task)
        .catch((error) => this._markFailed(task, error))
        .finally(() => {
          this.activeRuns.delete(run);
          this._pump();
        });
      this.activeRuns.add(run);
    }
  }

  async _run(task) {
    const controller = new AbortController();
    task.controller = controller;
    task.lastDataAt = Date.now();
    const stallTimer = setInterval(() => {
      if (!TERMINAL_STATUSES.has(task.status) && Date.now() - task.lastDataAt >= this.stallTimeoutMs) {
        if (!controller.signal.aborted) {
          task.timedOut = true;
          controller.abort();
        }
      }
    }, 1000);
    stallTimer.unref?.();
    let partPath = null;
    try {
      const response = await fetch(task.url, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          accept: '*/*',
          'accept-encoding': 'identity',
          'user-agent': USER_AGENT,
        },
        signal: controller.signal,
      });
      if (!response.ok) {
        try {
          await response.body?.cancel();
        } catch {
          // Nothing else to release.
        }
        throw new Error(`HTTP ${response.status}${response.statusText === '' ? '' : ` ${response.statusText}`}`);
      }
      if (response.body === null) throw new Error('response has no body');
      task.lastDataAt = Date.now();
      task.finalUrl = response.url === '' ? task.url : response.url;
      const declaredLength = parseContentLength(response.headers.get('content-length'));
      if (declaredLength !== null) task.total = declaredLength;
      const suggested = filenameFromContentDisposition(response.headers.get('content-disposition'));
      const name = sanitizeFilename(
        task.requestedFilename ?? suggested ?? filenameFromUrl(task.finalUrl),
        'download',
      );
      await mkdir(this.downloadDir, { recursive: true });
      const finalPath = await uniquePath(this.downloadDir, name, this.reservedPaths);
      task.reservedPath = finalPath;
      partPath = `${finalPath}.${task.id}.part`;
      task.filename = basename(finalPath);
      task.path = finalPath;
      task.partPath = partPath;
      const tracker = new Transform({
        transform(chunk, _encoding, callback) {
          task.bytes += chunk.length;
          const now = Date.now();
          task.lastDataAt = now;
          task.samples.push({ at: now, bytes: task.bytes });
          if (task.samples.length > 96) task.samples.splice(0, task.samples.length - 96);
          callback(null, chunk);
        },
      });
      await pipeline(Readable.fromWeb(response.body), tracker, createWriteStream(partPath, { flags: 'wx' }));
      if (task.cancelRequested) {
        await rm(partPath, { force: true }).catch(() => {});
        task.partPath = null;
        partPath = null;
        task.status = 'canceled';
        task.finishedAt = task.finishedAt ?? Date.now();
        task.path = null;
        return;
      }
      await rename(partPath, finalPath);
      task.partPath = null;
      partPath = null;
      if (task.cancelRequested) {
        await rm(finalPath, { force: true }).catch(() => {});
        task.status = 'canceled';
        task.finishedAt = task.finishedAt ?? Date.now();
        task.path = null;
        return;
      }
      task.status = 'completed';
      task.bytes = Math.max(task.bytes, 0);
      task.total = task.bytes;
      task.finishedAt = Date.now();
      task.error = null;
      this._pruneHistory();
    } catch (error) {
      if (partPath !== null) {
        await rm(partPath, { force: true }).catch(() => {});
        task.partPath = null;
      }
      if (task.cancelRequested || task.status === 'canceled') {
        task.status = 'canceled';
        task.finishedAt = task.finishedAt ?? Date.now();
        task.error = null;
        task.path = null;
      } else {
        task.status = 'failed';
        task.finishedAt = Date.now();
        task.path = null;
        task.error = task.timedOut
          ? `download stalled: no data for ${Math.round(this.stallTimeoutMs / 1000)}s`
          : normalizeError(error);
        this._pruneHistory();
      }
    } finally {
      clearInterval(stallTimer);
      task.controller = null;
      if (task.reservedPath !== null) {
        this.reservedPaths.delete(task.reservedPath);
        task.reservedPath = null;
      }
    }
  }

  _markFailed(task, error) {
    if (TERMINAL_STATUSES.has(task.status)) return;
    task.cancelRequested = false;
    task.status = 'failed';
    task.finishedAt = Date.now();
    task.path = null;
    task.error = normalizeError(error);
    if (task.reservedPath !== null) {
      this.reservedPaths.delete(task.reservedPath);
      task.reservedPath = null;
    }
    if (task.partPath !== null) {
      const target = task.partPath;
      task.partPath = null;
      void rm(target, { force: true }).catch(() => {});
    }
    this._pruneHistory();
  }

  _pruneHistory() {
    const history = [...this.tasks.values()]
      .filter(task => TERMINAL_STATUSES.has(task.status))
      .sort((left, right) => (left.finishedAt ?? 0) - (right.finishedAt ?? 0));
    let excess = history.length - this.historyLimit;
    for (const task of history) {
      if (excess <= 0) break;
      this.tasks.delete(task.id);
      excess -= 1;
    }
  }
}
