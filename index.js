/**
 * DownloadSeek Host half: background HTTP(S) downloads plus the agent tool
 * and owner-only HTTP API used by the sidebar UI.
 */
import z from '@deepseek-ai/schemastery';
import { defineTool } from '@deepseek-ai/dsh-tools';
import { API_PREFIX, createApiHandler } from './lib/api.js';
import { DownloadManager, defaultDownloadDir } from './lib/download-manager.js';

export const name = '@local/download-seek';
export const inject = ['tools'];

export const Config = z.object({
  downloadDir: z.string().default(defaultDownloadDir()),
  maxConcurrent: z.number().step(1).min(1).max(8).default(3),
  historyLimit: z.number().step(1).min(0).max(100).default(20),
  stallTimeoutMs: z.number().step(1).min(5000).max(3600000).default(120000),
});

const TOOL_NAME = 'download_seek';

function formatBytes(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = value;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${size.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function formatEta(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  const total = Math.ceil(seconds);
  if (total < 60) return `${total}s`;
  const minutes = Math.floor(total / 60);
  if (minutes < 60) {
    const rest = total % 60;
    return rest === 0 ? `${minutes}m` : `${minutes}m ${rest}s`;
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

function formatTask(task) {
  const label = task.filename ?? task.requestedFilename ?? task.url;
  if (task.status === 'downloading') {
    const percent = task.progress !== null ? `${Math.round(task.progress * 100)}%` : 'unknown progress';
    const size = task.total !== null
      ? `${formatBytes(task.bytes)} / ${formatBytes(task.total)}`
      : `${formatBytes(task.bytes)} downloaded`;
    const pieces = [size, percent];
    if (task.speed !== null && task.speed > 0) pieces.push(`${formatBytes(task.speed)}/s`);
    if (task.etaSeconds !== null) {
      const eta = formatEta(task.etaSeconds);
      if (eta !== null) pieces.push(`~${eta} left`);
    }
    return `- [downloading] ${task.id} ${label}: ${pieces.join(', ')}${task.path === null ? '' : ` -> ${task.path}`}`;
  }
  if (task.status === 'queued') return `- [queued] ${task.id} ${label}`;
  if (task.status === 'completed') {
    return `- [completed] ${task.id} ${label} (${formatBytes(task.bytes)})${task.path === null ? '' : ` -> ${task.path}`}`;
  }
  const error = task.error === null ? '' : `: ${task.error}`;
  return `- [${task.status}] ${task.id} ${label}${error}`;
}

function formatTaskList(snapshot) {
  const active = snapshot.tasks.filter(task => task.status === 'queued' || task.status === 'downloading');
  const finished = snapshot.tasks.filter(task => task.status !== 'queued' && task.status !== 'downloading');
  if (active.length === 0 && finished.length === 0) {
    return `No background downloads. Download folder: ${snapshot.downloadDir}`;
  }
  return [
    `Background downloads (${active.length} active, ${finished.length} finished):`,
    ...[...active, ...finished].map(formatTask),
    `Download folder: ${snapshot.downloadDir}`,
  ].join('\n');
}

function createDownloadTool(manager) {
  return defineTool({
    name: TOOL_NAME,
    host: 'independent',
    description: 'Manage HTTP(S) downloads that run in the background on the DSH host. "start" returns '
      + 'immediately while the file continues downloading to the configured download folder. The sidebar '
      + 'Downloads button shows live progress. Active transfers stop and partial files are removed when the '
      + 'plugin is disabled or the Host exits normally.',
    parameters: {
      action: {
        type: 'string',
        required: true,
        enum: ['start', 'list', 'cancel', 'clear'],
        description: 'start a download, list tasks and their progress, cancel one task, or clear finished history.',
      },
      url: {
        type: 'string',
        description: 'Absolute HTTP(S) URL to download. Required for action="start".',
      },
      filename: {
        type: 'string',
        description: 'Optional file name for action="start"; must not contain path separators. Defaults to the '
          + 'server-provided name or the URL file name.',
      },
      id: {
        type: 'string',
        description: 'Task id returned by start or list. Required for action="cancel".',
      },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      switch (args.action) {
        case 'start': {
          if (typeof args.url !== 'string' || args.url.trim() === '') {
            throw new Error('url is required when action is "start"');
          }
          const task = manager.start(args.url, args.filename);
          return `Started background download ${task.id} (${task.status}) for ${task.url}. Save folder: `
            + `${manager.downloadDir}. Follow progress with action="list" or the sidebar Downloads button.`;
        }
        case 'list':
          return formatTaskList(manager.snapshot());
        case 'cancel': {
          if (typeof args.id !== 'string' || args.id.trim() === '') {
            throw new Error('id is required when action is "cancel"');
          }
          const task = manager.cancel(args.id.trim());
          if (task === null) throw new Error(`Download task not found: ${args.id}`);
          return task.error === null
            ? `Download ${task.id} is now ${task.status}.`
            : `Download ${task.id} is now ${task.status} (${task.error}).`;
        }
        case 'clear': {
          const removed = manager.clearFinished();
          return removed === 0
            ? 'No finished downloads to clear.'
            : `Cleared ${removed} finished download${removed === 1 ? '' : 's'}.`;
        }
        default:
          throw new Error('Unsupported action; use "start", "list", "cancel", or "clear".');
      }
    },
  });
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {{downloadDir?: string, maxConcurrent?: number, historyLimit?: number, stallTimeoutMs?: number}} [config]
 */
export function apply(ctx, config) {
  const manager = new DownloadManager(config ?? {});
  const logger = ctx.logger ?? console;
  const handler = createApiHandler(manager, { logger });

  // Disposal is registered first so it unwinds after tool and route removal.
  ctx.effect(() => () => manager.dispose(), 'download-seek: manager');
  ctx.effect(
    () => ctx.tools.register(createDownloadTool(manager)),
    'download-seek: download_seek tool',
  );

  // The tool still works in compositions without an HTTP carrier; the sidebar
  // API exists only when a WebServer is present.
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(
      () => webCtx.webServer.register({
        kind: 'prefix',
        path: API_PREFIX,
        auth: 'required',
        handler,
      }),
      'download-seek: HTTP API',
    );
  });
}
