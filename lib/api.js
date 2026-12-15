/**
 * Owner-only HTTP API consumed by the browser half.
 *
 * The Host registers this handler as a required-auth prefix route. WebServer
 * and the peer passed to the handler own authentication; this module checks
 * the owner principal, methods, body size, and JSON shape.
 */

/** Host route path; the Client addresses it document-relatively (`download-seek/api`). */
export const API_PREFIX = '/download-seek/api';
const MAX_BODY_BYTES = 16 * 1024;

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

function sendJson(response, status, payload, extraHeaders = {}) {
  if (response.writableEnded || response.destroyed) return;
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...extraHeaders,
  });
  response.end(JSON.stringify(payload));
}

function sendError(response, status, code, message, extraHeaders = {}) {
  sendJson(response, status, { error: { code, message } }, extraHeaders);
}

function methodNotAllowed(response, allow) {
  sendError(response, 405, 'method_not_allowed', `Method not allowed; use ${allow}.`, { allow });
}

function readJsonBody(request) {
  return new Promise((resolveBody, rejectBody) => {
    const contentType = String(request.headers['content-type'] ?? '').split(';', 1)[0].trim().toLowerCase();
    if (contentType !== 'application/json') {
      rejectBody(new HttpError(415, 'unsupported_media_type', 'Content-Type must be application/json.'));
      return;
    }
    let settled = false;
    let size = 0;
    const chunks = [];
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      request.off('data', onData);
      request.off('end', onEnd);
      request.off('error', onError);
      request.off('aborted', onAborted);
      callback(value);
    };
    const onData = (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        request.resume();
        finish(rejectBody, new HttpError(413, 'payload_too_large', 'Request body is too large.'));
        return;
      }
      chunks.push(chunk);
    };
    const onEnd = () => {
      if (chunks.length === 0) {
        finish(resolveBody, {});
        return;
      }
      try {
        finish(resolveBody, JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        finish(rejectBody, new HttpError(400, 'invalid_json', 'Request body must be valid JSON.'));
      }
    };
    const onError = () => finish(rejectBody, new HttpError(400, 'request_failed', 'Could not read the request body.'));
    const onAborted = () => finish(rejectBody, new HttpError(400, 'request_aborted', 'Request was aborted.'));
    request.on('data', onData);
    request.on('end', onEnd);
    request.on('error', onError);
    request.on('aborted', onAborted);
  });
}

/**
 * Build the prefix handler registered on `ctx.webServer`.
 * @param {import('./download-manager.js').DownloadManager} manager
 * @param {{logger?: {warn: (...args: unknown[]) => void}}} [options]
 * @returns {(request: import('node:http').IncomingMessage, response: import('node:http').ServerResponse, peer?: {principal?: {kind?: string}}) => Promise<void>}
 */
export function createApiHandler(manager, options = {}) {
  const logger = options.logger ?? console;
  return async function handleDownloadSeekApi(request, response, peer) {
    if (peer?.principal?.kind !== 'owner') {
      sendError(response, 403, 'forbidden', 'Owner access is required.');
      return;
    }
    let url;
    try {
      url = new URL(request.url ?? '/', 'http://download-seek.invalid');
    } catch {
      sendError(response, 400, 'invalid_url', 'Invalid request URL.');
      return;
    }
    try {
      if (url.pathname === `${API_PREFIX}/state`) {
        if (request.method !== 'GET') {
          methodNotAllowed(response, 'GET');
          return;
        }
        sendJson(response, 200, manager.snapshot());
        return;
      }
      if (url.pathname === `${API_PREFIX}/cancel`) {
        if (request.method !== 'POST') {
          methodNotAllowed(response, 'POST');
          return;
        }
        const body = await readJsonBody(request);
        const id = body !== null && typeof body === 'object' && !Array.isArray(body) ? body.id : undefined;
        if (typeof id !== 'string' || id === '') {
          sendError(response, 400, 'invalid_request', 'A non-empty task id is required.');
          return;
        }
        const task = manager.cancel(id);
        if (task === null) {
          sendError(response, 404, 'not_found', 'Download task was not found.');
          return;
        }
        sendJson(response, 200, manager.snapshot());
        return;
      }
      if (url.pathname === `${API_PREFIX}/clear`) {
        if (request.method !== 'POST') {
          methodNotAllowed(response, 'POST');
          return;
        }
        await readJsonBody(request);
        manager.clearFinished();
        sendJson(response, 200, manager.snapshot());
        return;
      }
      sendError(response, 404, 'not_found', 'Unknown DownloadSeek API path.');
    } catch (error) {
      if (error instanceof HttpError) {
        sendError(response, error.status, error.code, error.message);
        return;
      }
      try {
        logger.warn('[download-seek] API request failed:', error);
      } catch {
        // Logging must not mask the response.
      }
      sendError(response, 500, 'internal_error', 'Unexpected server error.');
    }
  };
}
