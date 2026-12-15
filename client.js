/**
 * DownloadSeek browser half.
 *
 * Registers one sidebar footer action and a fixed panel above it. React comes
 * from the Harness browser module table; all other state is local to this
 * factory. The Host API is addressed document-relatively so the same module
 * works in the served Web app and in shells with a mounted transport.
 */
window.__ModuleLoader__.load({
  id: '@local/download-seek',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const {
      useCallback,
      useEffect,
      useLayoutEffect,
      useRef,
      useState,
      useSyncExternalStore,
    } = React;

    const NS = 'downloadSeek';
    const API = 'download-seek/api';
    const POLL_ACTIVE_MS = 1000;
    const POLL_IDLE_MS = 2000;
    const PANEL_WIDTH = 420;
    const PANEL_ID = 'download-seek-panel';
    const ACTIVE_STATUSES = new Set(['queued', 'downloading']);

    const zh = {
      trigger: '下载',
      triggerCount: '{count} 个',
      triggerAria: '后台下载：{count} 个进行中',
      triggerAriaIdle: '后台下载',
      panelTitle: '后台下载',
      summaryActive: '{count} 个进行中 · {speed}',
      summaryActiveNoSpeed: '{count} 个进行中',
      summaryIdle: '没有进行中的下载',
      close: '关闭',
      loading: '加载中…',
      readError: '无法读取下载任务：{message}',
      actionError: '操作失败：{message}',
      retry: '重试',
      emptyTitle: '还没有下载任务',
      emptyHint: '可以让 agent 使用 download_seek 工具开始一个后台下载。',
      sectionActive: '进行中',
      sectionFinished: '已结束',
      clearFinished: '清除已结束',
      clearing: '正在清除…',
      cancel: '取消',
      canceling: '正在取消…',
      cancelTask: '取消 {name}',
      announceSummary: '{active} 个进行中，{finished} 个已结束',
      statusQueued: '等待中',
      statusDownloading: '下载中',
      statusCompleted: '已完成',
      statusFailed: '失败',
      statusCanceled: '已取消',
      queuedHint: '等待空闲的下载位置',
      ofTotal: '{received} / {total}',
      downloadedUnknown: '已下载 {received} · 大小未知',
      eta: '剩余 {eta}',
      durationSeconds: '{n} 秒',
      durationMinutes: '{m} 分钟',
      durationMinutesSeconds: '{m} 分 {s} 秒',
      durationHours: '{h} 小时',
      durationHoursMinutes: '{h} 小时 {m} 分',
      progressAria: '{name} 下载进度',
      folderLabel: '保存位置',
    };

    const en = {
      trigger: 'Downloads',
      triggerCount: '{count} active',
      triggerAria: 'Background downloads: {count} active',
      triggerAriaIdle: 'Background downloads',
      panelTitle: 'Background downloads',
      summaryActive: '{count} in progress · {speed}',
      summaryActiveNoSpeed: '{count} in progress',
      summaryIdle: 'No active downloads',
      close: 'Close',
      loading: 'Loading…',
      readError: 'Could not read downloads: {message}',
      actionError: 'Action failed: {message}',
      retry: 'Retry',
      emptyTitle: 'No downloads yet',
      emptyHint: 'Ask the agent to start one with the download_seek tool.',
      sectionActive: 'In progress',
      sectionFinished: 'Finished',
      clearFinished: 'Clear finished',
      clearing: 'Clearing…',
      cancel: 'Cancel',
      canceling: 'Canceling…',
      cancelTask: 'Cancel {name}',
      announceSummary: '{active} active, {finished} finished',
      statusQueued: 'Queued',
      statusDownloading: 'Downloading',
      statusCompleted: 'Completed',
      statusFailed: 'Failed',
      statusCanceled: 'Canceled',
      queuedHint: 'Waiting for a free download slot',
      ofTotal: '{received} of {total}',
      downloadedUnknown: '{received} downloaded · unknown size',
      eta: '{eta} left',
      durationSeconds: '{n}s',
      durationMinutes: '{m}m',
      durationMinutesSeconds: '{m}m {s}s',
      durationHours: '{h}h',
      durationHoursMinutes: '{h}h {m}m',
      progressAria: '{name} download progress',
      folderLabel: 'Download folder',
    };

    const ja = {
      trigger: 'ダウンロード',
      triggerCount: '{count} 件',
      triggerAria: 'バックグラウンドダウンロード：{count} 件進行中',
      triggerAriaIdle: 'バックグラウンドダウンロード',
      panelTitle: 'バックグラウンドダウンロード',
      summaryActive: '{count} 件進行中 · {speed}',
      summaryActiveNoSpeed: '{count} 件進行中',
      summaryIdle: '進行中のダウンロードはありません',
      close: '閉じる',
      loading: '読み込み中…',
      readError: 'ダウンロードを読み込めませんでした：{message}',
      actionError: '操作に失敗しました：{message}',
      retry: '再試行',
      emptyTitle: 'ダウンロードはまだありません',
      emptyHint: 'エージェントに download_seek ツールでバックグラウンドダウンロードを開始してもらってください。',
      sectionActive: '進行中',
      sectionFinished: '終了済み',
      clearFinished: '終了済みをクリア',
      clearing: 'クリア中…',
      cancel: 'キャンセル',
      canceling: 'キャンセル中…',
      cancelTask: '{name} をキャンセル',
      announceSummary: '{active} 件進行中、{finished} 件終了',
      statusQueued: '待機中',
      statusDownloading: 'ダウンロード中',
      statusCompleted: '完了',
      statusFailed: '失敗',
      statusCanceled: 'キャンセル済み',
      queuedHint: '空きダウンロード枠を待っています',
      ofTotal: '{received} / {total}',
      downloadedUnknown: '{received} をダウンロード済み · サイズ不明',
      eta: '残り {eta}',
      durationSeconds: '{n} 秒',
      durationMinutes: '{m} 分',
      durationMinutesSeconds: '{m} 分 {s} 秒',
      durationHours: '{h} 時間',
      durationHoursMinutes: '{h} 時間 {m} 分',
      progressAria: '{name} のダウンロード進捗',
      folderLabel: '保存先',
    };

    const es = {
      trigger: 'Descargas',
      triggerCount: '{count} activas',
      triggerAria: 'Descargas en segundo plano: {count} activas',
      triggerAriaIdle: 'Descargas en segundo plano',
      panelTitle: 'Descargas en segundo plano',
      summaryActive: '{count} en curso · {speed}',
      summaryActiveNoSpeed: '{count} en curso',
      summaryIdle: 'No hay descargas activas',
      close: 'Cerrar',
      loading: 'Cargando…',
      readError: 'No se pudieron leer las descargas: {message}',
      actionError: 'La acción falló: {message}',
      retry: 'Reintentar',
      emptyTitle: 'Aún no hay descargas',
      emptyHint: 'Pide al agente que inicie una con la herramienta download_seek.',
      sectionActive: 'En curso',
      sectionFinished: 'Finalizadas',
      clearFinished: 'Borrar finalizadas',
      clearing: 'Borrando…',
      cancel: 'Cancelar',
      canceling: 'Cancelando…',
      cancelTask: 'Cancelar {name}',
      announceSummary: '{active} en curso, {finished} finalizadas',
      statusQueued: 'En cola',
      statusDownloading: 'Descargando',
      statusCompleted: 'Completada',
      statusFailed: 'Fallida',
      statusCanceled: 'Cancelada',
      queuedHint: 'Esperando una ranura de descarga libre',
      ofTotal: '{received} de {total}',
      downloadedUnknown: '{received} descargados · tamaño desconocido',
      eta: 'Quedan {eta}',
      durationSeconds: '{n} s',
      durationMinutes: '{m} min',
      durationMinutesSeconds: '{m} min {s} s',
      durationHours: '{h} h',
      durationHoursMinutes: '{h} h {m} min',
      progressAria: 'Progreso de descarga de {name}',
      folderLabel: 'Carpeta de destino',
    };

    const fr = {
      trigger: 'Téléchargements',
      triggerCount: '{count} actifs',
      triggerAria: 'Téléchargements en arrière-plan : {count} actifs',
      triggerAriaIdle: 'Téléchargements en arrière-plan',
      panelTitle: 'Téléchargements en arrière-plan',
      summaryActive: '{count} en cours · {speed}',
      summaryActiveNoSpeed: '{count} en cours',
      summaryIdle: 'Aucun téléchargement en cours',
      close: 'Fermer',
      loading: 'Chargement…',
      readError: 'Impossible de lire les téléchargements : {message}',
      actionError: 'Échec de l’action : {message}',
      retry: 'Réessayer',
      emptyTitle: 'Aucun téléchargement pour l’instant',
      emptyHint: 'Demandez à l’agent d’en lancer un avec l’outil download_seek.',
      sectionActive: 'En cours',
      sectionFinished: 'Terminés',
      clearFinished: 'Effacer les terminés',
      clearing: 'Effacement…',
      cancel: 'Annuler',
      canceling: 'Annulation…',
      cancelTask: 'Annuler {name}',
      announceSummary: '{active} en cours, {finished} terminés',
      statusQueued: 'En attente',
      statusDownloading: 'Téléchargement',
      statusCompleted: 'Terminé',
      statusFailed: 'Échec',
      statusCanceled: 'Annulé',
      queuedHint: 'En attente d’une place de téléchargement disponible',
      ofTotal: '{received} sur {total}',
      downloadedUnknown: '{received} téléchargés · taille inconnue',
      eta: 'Reste {eta}',
      durationSeconds: '{n} s',
      durationMinutes: '{m} min',
      durationMinutesSeconds: '{m} min {s} s',
      durationHours: '{h} h',
      durationHoursMinutes: '{h} h {m} min',
      progressAria: 'Progression du téléchargement de {name}',
      folderLabel: 'Dossier de destination',
    };

    const de = {
      trigger: 'Downloads',
      triggerCount: '{count} aktiv',
      triggerAria: 'Hintergrunddownloads: {count} aktiv',
      triggerAriaIdle: 'Hintergrunddownloads',
      panelTitle: 'Hintergrunddownloads',
      summaryActive: '{count} aktiv · {speed}',
      summaryActiveNoSpeed: '{count} aktiv',
      summaryIdle: 'Keine aktiven Downloads',
      close: 'Schließen',
      loading: 'Laden…',
      readError: 'Downloads konnten nicht gelesen werden: {message}',
      actionError: 'Aktion fehlgeschlagen: {message}',
      retry: 'Erneut versuchen',
      emptyTitle: 'Noch keine Downloads',
      emptyHint: 'Bitten Sie den Agenten, mit dem Tool download_seek einen zu starten.',
      sectionActive: 'Laufend',
      sectionFinished: 'Beendet',
      clearFinished: 'Beendete entfernen',
      clearing: 'Wird entfernt…',
      cancel: 'Abbrechen',
      canceling: 'Wird abgebrochen…',
      cancelTask: '{name} abbrechen',
      announceSummary: '{active} aktiv, {finished} beendet',
      statusQueued: 'In Warteschlange',
      statusDownloading: 'Wird heruntergeladen',
      statusCompleted: 'Abgeschlossen',
      statusFailed: 'Fehlgeschlagen',
      statusCanceled: 'Abgebrochen',
      queuedHint: 'Wartet auf einen freien Downloadplatz',
      ofTotal: '{received} von {total}',
      downloadedUnknown: '{received} heruntergeladen · Größe unbekannt',
      eta: 'Noch {eta}',
      durationSeconds: '{n} s',
      durationMinutes: '{m} Min.',
      durationMinutesSeconds: '{m} Min. {s} s',
      durationHours: '{h} Std.',
      durationHoursMinutes: '{h} Std. {m} Min.',
      progressAria: 'Downloadfortschritt von {name}',
      folderLabel: 'Zielordner',
    };

    const ru = {
      trigger: 'Загрузки',
      triggerCount: '{count} в работе',
      triggerAria: 'Фоновые загрузки: {count} в работе',
      triggerAriaIdle: 'Фоновые загрузки',
      panelTitle: 'Фоновые загрузки',
      summaryActive: '{count} в работе · {speed}',
      summaryActiveNoSpeed: '{count} в работе',
      summaryIdle: 'Нет активных загрузок',
      close: 'Закрыть',
      loading: 'Загрузка…',
      readError: 'Не удалось прочитать загрузки: {message}',
      actionError: 'Не удалось выполнить действие: {message}',
      retry: 'Повторить',
      emptyTitle: 'Загрузок пока нет',
      emptyHint: 'Попросите агента начать загрузку с помощью инструмента download_seek.',
      sectionActive: 'В работе',
      sectionFinished: 'Завершённые',
      clearFinished: 'Очистить завершённые',
      clearing: 'Очистка…',
      cancel: 'Отменить',
      canceling: 'Отмена…',
      cancelTask: 'Отменить {name}',
      announceSummary: '{active} в работе, {finished} завершено',
      statusQueued: 'В очереди',
      statusDownloading: 'Загружается',
      statusCompleted: 'Готово',
      statusFailed: 'Ошибка',
      statusCanceled: 'Отменено',
      queuedHint: 'Ожидание свободного слота загрузки',
      ofTotal: '{received} из {total}',
      downloadedUnknown: 'Загружено {received} · размер неизвестен',
      eta: 'Осталось {eta}',
      durationSeconds: '{n} с',
      durationMinutes: '{m} мин',
      durationMinutesSeconds: '{m} мин {s} с',
      durationHours: '{h} ч',
      durationHoursMinutes: '{h} ч {m} мин',
      progressAria: 'Ход загрузки {name}',
      folderLabel: 'Папка сохранения',
    };

    const pt = {
      trigger: 'Downloads',
      triggerCount: '{count} ativos',
      triggerAria: 'Downloads em segundo plano: {count} ativos',
      triggerAriaIdle: 'Downloads em segundo plano',
      panelTitle: 'Downloads em segundo plano',
      summaryActive: '{count} em andamento · {speed}',
      summaryActiveNoSpeed: '{count} em andamento',
      summaryIdle: 'Nenhum download em andamento',
      close: 'Fechar',
      loading: 'Carregando…',
      readError: 'Não foi possível ler os downloads: {message}',
      actionError: 'Falha na ação: {message}',
      retry: 'Tentar novamente',
      emptyTitle: 'Ainda não há downloads',
      emptyHint: 'Peça ao agente para iniciar um com a ferramenta download_seek.',
      sectionActive: 'Em andamento',
      sectionFinished: 'Finalizados',
      clearFinished: 'Limpar finalizados',
      clearing: 'Limpando…',
      cancel: 'Cancelar',
      canceling: 'Cancelando…',
      cancelTask: 'Cancelar {name}',
      announceSummary: '{active} em andamento, {finished} finalizados',
      statusQueued: 'Na fila',
      statusDownloading: 'Baixando',
      statusCompleted: 'Concluído',
      statusFailed: 'Falhou',
      statusCanceled: 'Cancelado',
      queuedHint: 'Aguardando uma vaga de download livre',
      ofTotal: '{received} de {total}',
      downloadedUnknown: '{received} baixados · tamanho desconhecido',
      eta: 'Faltam {eta}',
      durationSeconds: '{n} s',
      durationMinutes: '{m} min',
      durationMinutesSeconds: '{m} min {s} s',
      durationHours: '{h} h',
      durationHoursMinutes: '{h} h {m} min',
      progressAria: 'Progresso do download de {name}',
      folderLabel: 'Pasta de destino',
    };

    const STATUS_KEYS = {
      queued: 'statusQueued',
      downloading: 'statusDownloading',
      completed: 'statusCompleted',
      failed: 'statusFailed',
      canceled: 'statusCanceled',
    };

    function errorText(error) {
      if (error === null || error === undefined) return 'Unknown error';
      if (typeof error === 'string') return error;
      if (typeof error.message === 'string' && error.message !== '') return error.message;
      return String(error);
    }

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

    function formatSpeed(bytesPerSecond) {
      if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return null;
      return `${formatBytes(bytesPerSecond)}/s`;
    }

    function formatEta(seconds, t) {
      if (!Number.isFinite(seconds) || seconds < 0) return null;
      const total = Math.ceil(seconds);
      if (total < 60) return t('durationSeconds', { n: total });
      const minutes = Math.floor(total / 60);
      if (minutes < 60) {
        const rest = total % 60;
        return rest === 0
          ? t('durationMinutes', { m: minutes })
          : t('durationMinutesSeconds', { m: minutes, s: rest });
      }
      const hours = Math.floor(minutes / 60);
      const rest = minutes % 60;
      return rest === 0
        ? t('durationHours', { h: hours })
        : t('durationHoursMinutes', { h: hours, m: rest });
    }

    function finiteOrNull(value) {
      return typeof value === 'number' && Number.isFinite(value) ? value : null;
    }

    function normalizeTask(raw) {
      if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
      if (typeof raw.id !== 'string' || raw.id === '') return null;
      const status = typeof raw.status === 'string' && Object.prototype.hasOwnProperty.call(STATUS_KEYS, raw.status)
        ? raw.status
        : null;
      if (status === null) return null;
      const total = finiteOrNull(raw.total);
      const progress = finiteOrNull(raw.progress);
      return {
        id: raw.id,
        url: typeof raw.url === 'string' ? raw.url : '',
        finalUrl: typeof raw.finalUrl === 'string' ? raw.finalUrl : null,
        filename: typeof raw.filename === 'string' && raw.filename !== '' ? raw.filename : null,
        requestedFilename: typeof raw.requestedFilename === 'string' && raw.requestedFilename !== ''
          ? raw.requestedFilename
          : null,
        path: typeof raw.path === 'string' && raw.path !== '' ? raw.path : null,
        status,
        bytes: Math.max(0, finiteOrNull(raw.bytes) ?? 0),
        total: total !== null && total >= 0 ? total : null,
        progress: progress === null ? null : Math.max(0, Math.min(1, progress)),
        speed: finiteOrNull(raw.speed),
        etaSeconds: finiteOrNull(raw.etaSeconds),
        createdAt: finiteOrNull(raw.createdAt) ?? 0,
        startedAt: finiteOrNull(raw.startedAt),
        finishedAt: finiteOrNull(raw.finishedAt),
        error: typeof raw.error === 'string' && raw.error !== '' ? raw.error : null,
      };
    }

    function normalizeSnapshot(raw) {
      if (raw === null || typeof raw !== 'object' || Array.isArray(raw) || !Array.isArray(raw.tasks)) return null;
      if (typeof raw.instanceId !== 'string' || typeof raw.seq !== 'number' || !Number.isFinite(raw.seq)) return null;
      const tasks = [];
      for (const item of raw.tasks) {
        const task = normalizeTask(item);
        if (task !== null) tasks.push(task);
      }
      return {
        instanceId: raw.instanceId,
        seq: raw.seq,
        tasks,
        activeCount: tasks.filter(task => ACTIVE_STATUSES.has(task.status)).length,
        finishedCount: tasks.filter(task => !ACTIVE_STATUSES.has(task.status)).length,
        downloadDir: typeof raw.downloadDir === 'string' ? raw.downloadDir : null,
      };
    }

    function hostLabel(url) {
      if (typeof url !== 'string' || url === '') return null;
      try {
        return new URL(url).host;
      } catch {
        return url;
      }
    }

    function urlFileName(url) {
      if (typeof url !== 'string' || url === '') return null;
      try {
        const segment = new URL(url).pathname.split('/').filter(Boolean).pop();
        if (segment === undefined || segment === '') return null;
        try {
          return decodeURIComponent(segment);
        } catch {
          return segment;
        }
      } catch {
        return null;
      }
    }

    function taskLabel(task) {
      return task.filename ?? task.requestedFilename ?? urlFileName(task.url) ?? hostLabel(task.url) ?? task.id;
    }

    function isActive(task) {
      return ACTIVE_STATUSES.has(task.status);
    }

    function createStore() {
      let state = {
        instanceId: null,
        seq: -1,
        tasks: [],
        activeCount: 0,
        finishedCount: 0,
        downloadDir: null,
        loaded: false,
        readError: null,
      };
      const listeners = new Set();
      let wake = null;

      function emit() {
        for (const listener of [...listeners]) listener();
      }

      function applySnapshot(next) {
        if (state.instanceId !== null
          && state.instanceId === next.instanceId
          && next.seq < state.seq) {
          if (state.readError !== null) {
            state = { ...state, readError: null };
            emit();
          }
          return;
        }
        state = {
          ...next,
          loaded: true,
          readError: null,
        };
        emit();
      }

      function setReadError(message) {
        if (state.readError === message) return;
        state = { ...state, readError: message };
        emit();
      }

      async function readJsonResponse(response) {
        let payload = null;
        try {
          payload = await response.json();
        } catch {
          // Reported below using the HTTP status.
        }
        if (!response.ok) {
          const serverMessage = payload !== null
            && typeof payload === 'object'
            && payload.error !== null
            && typeof payload.error === 'object'
            && typeof payload.error.message === 'string'
            ? payload.error.message
            : null;
          throw new Error(serverMessage ?? `HTTP ${response.status}`);
        }
        const next = normalizeSnapshot(payload);
        if (next === null) throw new Error('Invalid response from the download service');
        return next;
      }

      async function post(path, body) {
        const response = await fetch(`${API}/${path}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify(body),
          credentials: 'same-origin',
          cache: 'no-store',
        });
        const next = await readJsonResponse(response);
        applySnapshot(next);
      }

      function start() {
        let stopped = false;
        let timer = null;
        let inFlight = false;
        let controller = null;

        const schedule = () => {
          if (stopped) return;
          if (timer !== null) clearTimeout(timer);
          const delay = state.activeCount > 0 ? POLL_ACTIVE_MS : POLL_IDLE_MS;
          timer = setTimeout(() => {
            timer = null;
            void tick();
          }, delay);
        };

        const tick = async () => {
          if (stopped || inFlight) return;
          if (typeof document !== 'undefined' && document.hidden) {
            schedule();
            return;
          }
          inFlight = true;
          controller = new AbortController();
          try {
            const response = await fetch(`${API}/state`, {
              headers: { accept: 'application/json' },
              credentials: 'same-origin',
              cache: 'no-store',
              signal: controller.signal,
            });
            if (stopped) return;
            const next = await readJsonResponse(response);
            if (stopped) return;
            applySnapshot(next);
          } catch (error) {
            if (!stopped) setReadError(errorText(error));
          } finally {
            inFlight = false;
            controller = null;
            schedule();
          }
        };

        const onVisibilityChange = () => {
          if (stopped || document.hidden) return;
          if (timer !== null) {
            clearTimeout(timer);
            timer = null;
          }
          void tick();
        };

        const wakeUp = () => {
          if (stopped || inFlight) return;
          if (timer !== null) {
            clearTimeout(timer);
            timer = null;
          }
          void tick();
        };

        wake = wakeUp;
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibilityChange);
        void tick();

        return () => {
          stopped = true;
          wake = null;
          if (timer !== null) clearTimeout(timer);
          controller?.abort();
          if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibilityChange);
        };
      }

      return {
        subscribe(listener) {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
        getSnapshot() {
          return state;
        },
        start,
        refresh() {
          if (wake !== null) wake();
        },
        cancelTask(id) {
          return post('cancel', { id });
        },
        clearFinished() {
          return post('clear', {});
        },
      };
    }

    function DownloadGlyph({ size }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 36 36',
          fill: 'none',
          'aria-hidden': true,
          focusable: 'false',
        },
        h('circle', { cx: 18, cy: 18, r: 11.25, stroke: 'var(--dsw-alias-border-l2)', strokeWidth: 2.5 }),
        h('path', {
          d: 'M18 6.75 A11.25 11.25 0 1 1 7.19 21.35',
          stroke: 'var(--dsw-alias-brand-primary)',
          strokeWidth: 2.5,
          strokeLinecap: 'round',
        }),
        h('path', {
          d: 'M18 10.25 V20.5 M13.9 16.6 L18 20.7 L22.1 16.6',
          stroke: 'var(--dsw-alias-label-primary)',
          strokeWidth: 2.5,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      );
    }

    function CloseGlyph() {
      return h(
        'svg',
        { width: 14, height: 14, viewBox: '0 0 14 14', fill: 'none', 'aria-hidden': true, focusable: 'false' },
        h('path', {
          d: 'M3 3 L11 11 M11 3 L3 11',
          stroke: 'currentColor',
          strokeWidth: 1.4,
          strokeLinecap: 'round',
        }),
      );
    }

    function activeMeta(task, t) {
      if (task.status === 'queued') return t('queuedHint');
      const pieces = [];
      if (task.total !== null && task.total > 0) {
        pieces.push(t('ofTotal', { received: formatBytes(task.bytes), total: formatBytes(task.total) }));
      } else {
        pieces.push(t('downloadedUnknown', { received: formatBytes(task.bytes) }));
      }
      const speed = task.speed === null ? null : formatSpeed(task.speed);
      if (speed !== null) pieces.push(speed);
      const eta = task.etaSeconds === null ? null : formatEta(task.etaSeconds, t);
      if (eta !== null) pieces.push(t('eta', { eta }));
      return pieces.join(' · ');
    }

    function ActiveTaskRow({ task, t, busy, onCancel }) {
      const name = taskLabel(task);
      const percent = task.progress === null ? null : Math.round(task.progress * 100);
      const knownTotal = task.total !== null && task.total > 0;
      const downloading = task.status === 'downloading';
      const meta = activeMeta(task, t);
      const indeterminate = downloading && !knownTotal;
      const valueText = knownTotal && percent !== null
        ? t('ofTotal', { received: formatBytes(task.bytes), total: formatBytes(task.total) })
        : t('downloadedUnknown', { received: formatBytes(task.bytes) });
      return h(
        'li',
        { className: 'dlseek-task', 'data-status': task.status },
        h(
          'div',
          { className: 'dlseek-taskTop' },
          h('span', { className: 'dlseek-taskName', title: task.path ?? task.url }, name),
          downloading && percent !== null
            ? h('span', { className: 'dlseek-taskPercent' }, `${percent}%`)
            : null,
        ),
        downloading
          ? h(
            'div',
            {
              className: `dlseek-progress${indeterminate ? ' dlseek-progressIndeterminate' : ''}`,
              role: 'progressbar',
              'aria-label': t('progressAria', { name }),
              'aria-valuemin': 0,
              'aria-valuemax': 100,
              'aria-valuenow': indeterminate ? undefined : percent ?? undefined,
              'aria-valuetext': valueText,
            },
            h('span', indeterminate ? null : { style: { width: `${percent ?? 0}%` } }),
          )
          : null,
        h(
          'div',
          { className: 'dlseek-taskBottom' },
          h('span', { className: 'dlseek-status', 'data-status': task.status }, t(STATUS_KEYS[task.status])),
          h('span', { className: 'dlseek-taskMeta' }, meta),
          h(
            'button',
            {
              type: 'button',
              className: 'dlseek-cancel',
              'aria-label': t('cancelTask', { name }),
              disabled: busy,
              onClick: () => onCancel(task.id),
            },
            busy ? t('canceling') : t('cancel'),
          ),
        ),
      );
    }

    function FinishedTaskRow({ task, t }) {
      const name = taskLabel(task);
      let meta = null;
      if (task.status === 'completed') {
        meta = task.path === null ? formatBytes(task.bytes) : `${formatBytes(task.bytes)} · ${task.path}`;
      }
      return h(
        'li',
        { className: 'dlseek-task', 'data-status': task.status },
        h(
          'div',
          { className: 'dlseek-taskTop' },
          h('span', { className: 'dlseek-taskName', title: task.path ?? task.url }, name),
          h('span', { className: 'dlseek-status', 'data-status': task.status }, t(STATUS_KEYS[task.status])),
        ),
        meta === null ? null : h('div', { className: 'dlseek-finishedMeta', title: task.path ?? undefined }, meta),
        task.status === 'failed' && task.error !== null
          ? h('div', { className: 'dlseek-taskError', role: 'alert' }, task.error)
          : null,
      );
    }

    function FooterAction({ wide, useDocumentViewport, t, store }) {
      const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
      const viewport = useDocumentViewport();
      const [open, setOpen] = useState(false);
      const [anchor, setAnchor] = useState(null);
      const [pendingTasks, setPendingTasks] = useState(() => new Set());
      const [clearing, setClearing] = useState(false);
      const [actionError, setActionError] = useState(null);
      const [announcement, setAnnouncement] = useState('');
      const rootRef = useRef(null);
      const triggerRef = useRef(null);
      const previousActive = useRef(null);
      const structureRef = useRef(null);
      const focusGuardRef = useRef(false);
      const focusGuardTimer = useRef(null);

      const disarmFocusGuard = useCallback(() => {
        focusGuardRef.current = false;
        if (focusGuardTimer.current !== null) {
          window.clearTimeout(focusGuardTimer.current);
          focusGuardTimer.current = null;
        }
      }, []);

      const armFocusGuard = useCallback((delay) => {
        focusGuardRef.current = true;
        if (focusGuardTimer.current !== null) window.clearTimeout(focusGuardTimer.current);
        focusGuardTimer.current = window.setTimeout(() => {
          focusGuardRef.current = false;
          focusGuardTimer.current = null;
        }, delay);
      }, []);

      const closePanel = useCallback((focusTrigger) => {
        disarmFocusGuard();
        setOpen(false);
        if (focusTrigger) triggerRef.current?.focus();
      }, [disarmFocusGuard]);

      useEffect(() => () => {
        if (focusGuardTimer.current !== null) {
          window.clearTimeout(focusGuardTimer.current);
          focusGuardTimer.current = null;
        }
      }, []);

      useEffect(() => {
        const previous = previousActive.current;
        previousActive.current = state.activeCount;
        if (state.activeCount > 0 && (previous === null || previous === 0)) {
          setActionError(null);
          setOpen(true);
        }
      }, [state.activeCount]);

      useEffect(() => {
        if (!open) return undefined;
        const onPointerDown = (event) => {
          if (rootRef.current !== null && !rootRef.current.contains(event.target)) {
            disarmFocusGuard();
            setOpen(false);
          }
        };
        const onKeyDown = (event) => {
          if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
          const focusWasInside = rootRef.current?.contains(document.activeElement) === true;
          disarmFocusGuard();
          setOpen(false);
          if (focusWasInside) triggerRef.current?.focus();
        };
        document.addEventListener('pointerdown', onPointerDown, true);
        document.addEventListener('keydown', onKeyDown);
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true);
          document.removeEventListener('keydown', onKeyDown);
        };
      }, [open, disarmFocusGuard]);

      useLayoutEffect(() => {
        if (!open) return;
        const rect = rootRef.current?.getBoundingClientRect();
        if (rect === undefined) return;
        const panelWidth = Math.min(PANEL_WIDTH, Math.max(0, viewport.width - 24));
        const left = Math.max(8, Math.min(rect.left, Math.max(8, viewport.width - panelWidth - 8)));
        const bottom = Math.max(8, viewport.height - rect.top + 8);
        setAnchor({ left, bottom });
      }, [open, viewport.width, viewport.height, wide]);

      useEffect(() => {
        if (!focusGuardRef.current) return;
        if (!open) {
          disarmFocusGuard();
          return;
        }
        const active = document.activeElement;
        if (active === null || active === document.body) {
          disarmFocusGuard();
          triggerRef.current?.focus();
        }
      }, [open, state, pendingTasks, clearing, actionError, disarmFocusGuard]);

      useEffect(() => {
        if (!state.loaded) return;
        const signature = [...state.tasks]
          .sort((left, right) => left.id.localeCompare(right.id))
          .map(task => `${task.id}:${task.status}`)
          .join('|');
        if (structureRef.current === signature) return;
        structureRef.current = signature;
        setAnnouncement(t('announceSummary', {
          active: state.activeCount,
          finished: state.finishedCount,
        }));
      }, [state.tasks, state.loaded, state.activeCount, state.finishedCount, t]);

      const handleCancel = useCallback(async (id) => {
        setPendingTasks(current => {
          const next = new Set(current);
          next.add(id);
          return next;
        });
        setActionError(null);
        try {
          await store.cancelTask(id);
          armFocusGuard(2500);
        } catch (error) {
          setActionError(t('actionError', { message: errorText(error) }));
        } finally {
          setPendingTasks(current => {
            if (!current.has(id)) return current;
            const next = new Set(current);
            next.delete(id);
            return next;
          });
        }
      }, [store, t, armFocusGuard]);

      const handleClear = useCallback(async () => {
        setClearing(true);
        setActionError(null);
        try {
          await store.clearFinished();
          armFocusGuard(2500);
        } catch (error) {
          setActionError(t('actionError', { message: errorText(error) }));
        } finally {
          setClearing(false);
        }
      }, [store, t, armFocusGuard]);

      const handleRetry = useCallback(() => {
        armFocusGuard(6000);
        store.refresh();
      }, [store, armFocusGuard]);

      const activeTasks = state.tasks.filter(isActive);
      const finishedTasks = state.tasks.filter(task => !isActive(task));
      let totalSpeed = 0;
      for (const task of activeTasks) {
        if (task.speed !== null && task.speed > 0) totalSpeed += task.speed;
      }
      const speedText = formatSpeed(totalSpeed);
      const summary = activeTasks.length > 0
        ? (speedText === null
          ? t('summaryActiveNoSpeed', { count: activeTasks.length })
          : t('summaryActive', { count: activeTasks.length, speed: speedText }))
        : t('summaryIdle');
      const triggerLabel = state.activeCount > 0
        ? t('triggerAria', { count: state.activeCount })
        : t('triggerAriaIdle');

      const errorBanner = state.readError === null
        ? null
        : h(
          'div',
          { className: 'dlseek-error', role: 'alert' },
          h('span', { className: 'dlseek-errorText' }, t('readError', { message: state.readError })),
          h(
            'button',
            { type: 'button', className: 'dlseek-retry', onClick: handleRetry },
            t('retry'),
          ),
        );

      const actionErrorBanner = actionError === null
        ? null
        : h(
          'div',
          { className: 'dlseek-error', role: 'alert' },
          h('span', { className: 'dlseek-errorText' }, actionError),
        );

      const bodyChildren = [];
      if (actionErrorBanner !== null) bodyChildren.push(h(React.Fragment, { key: 'action-error' }, actionErrorBanner));
      if (state.readError !== null) bodyChildren.push(h(React.Fragment, { key: 'read-error' }, errorBanner));

      if (!state.loaded && state.readError === null) {
        bodyChildren.push(h('p', { key: 'loading', className: 'dlseek-note' }, t('loading')));
      } else if (state.loaded && state.tasks.length === 0 && state.readError === null) {
        bodyChildren.push(
          h(
            'div',
            { key: 'empty', className: 'dlseek-empty' },
            h('span', { className: 'dlseek-emptyTitle' }, t('emptyTitle')),
            h('span', { className: 'dlseek-emptyHint' }, t('emptyHint')),
          ),
        );
      } else {
        if (activeTasks.length > 0) {
          bodyChildren.push(
            h(
              'section',
              { key: 'active', className: 'dlseek-section', 'aria-label': t('sectionActive') },
              h(
                'div',
                { className: 'dlseek-sectionHead' },
                h('span', { className: 'dlseek-sectionTitle' }, t('sectionActive')),
              ),
              h(
                'ul',
                { className: 'dlseek-tasks' },
                activeTasks.map(task => h(ActiveTaskRow, {
                  key: task.id,
                  task,
                  t,
                  busy: pendingTasks.has(task.id),
                  onCancel: handleCancel,
                })),
              ),
            ),
          );
        }
        if (finishedTasks.length > 0) {
          bodyChildren.push(
            h(
              'section',
              { key: 'finished', className: 'dlseek-section', 'aria-label': t('sectionFinished') },
              h(
                'div',
                { className: 'dlseek-sectionHead' },
                h('span', { className: 'dlseek-sectionTitle' }, t('sectionFinished')),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dlseek-clear',
                    disabled: clearing,
                    onClick: () => { void handleClear(); },
                  },
                  clearing ? t('clearing') : t('clearFinished'),
                ),
              ),
              h(
                'ul',
                { className: 'dlseek-tasks' },
                finishedTasks.map(task => h(FinishedTaskRow, { key: task.id, task, t })),
              ),
            ),
          );
        }
      }

      const panel = open && anchor !== null
        ? h(
          'section',
          {
            className: 'dlseek-panel',
            style: anchor,
            role: 'dialog',
            'aria-label': t('panelTitle'),
            'aria-modal': 'false',
            id: PANEL_ID,
          },
          h(
            'header',
            { className: 'dlseek-panelHeader' },
            h(
              'div',
              { className: 'dlseek-panelHeading' },
              h('span', { className: 'dlseek-panelTitle' }, t('panelTitle')),
              h('span', { className: 'dlseek-panelSummary' }, summary),
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'dlseek-close',
                'aria-label': t('close'),
                onClick: () => closePanel(true),
              },
              h(CloseGlyph, null),
            ),
          ),
          h('div', { className: 'dlseek-panelBody' }, bodyChildren),
          h(
            'footer',
            { className: 'dlseek-panelFoot' },
            h('span', { className: 'dlseek-footLabel' }, t('folderLabel')),
            h('span', { className: 'dlseek-footPath', title: state.downloadDir ?? undefined }, state.downloadDir ?? '…'),
          ),
        )
        : null;

      return h(
        'div',
        { ref: rootRef, className: `dlseek-layer${wide ? '' : ' dlseek-layerRail'}` },
        h(
          'button',
          {
            ref: triggerRef,
            type: 'button',
            className: 'dlseek-trigger',
            'aria-label': triggerLabel,
            title: triggerLabel,
            'aria-haspopup': 'dialog',
            'aria-expanded': open,
            'aria-controls': PANEL_ID,
            onClick: () => {
              disarmFocusGuard();
              setActionError(null);
              setOpen(value => !value);
            },
          },
          h('span', { className: 'dlseek-triggerIcon', 'aria-hidden': true }, h(DownloadGlyph, { size: wide ? 16 : 18 })),
          wide ? h('span', { className: 'dlseek-triggerLabel' }, t('trigger')) : null,
          wide && state.activeCount > 0
            ? h('span', { className: 'dlseek-triggerCount' }, t('triggerCount', { count: state.activeCount }))
            : null,
          !wide && state.activeCount > 0
            ? h(
              'span',
              { className: 'dlseek-triggerBadge', 'aria-hidden': true },
              state.activeCount > 9 ? '9+' : String(state.activeCount),
            )
            : null,
        ),
        panel,
        h(
          'span',
          {
            className: 'dlseek-sr',
            role: 'status',
            'aria-live': 'polite',
            'aria-atomic': 'true',
          },
          announcement,
        ),
      );
    }

    const CSS = `
.dlseek-layer{position:relative;flex:none;display:flex;align-items:center;width:100%;min-width:0;height:42px;margin:8px 0 0}
.dlseek-layer *{box-sizing:border-box}
.dlseek-sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
.dlseek-layerRail{width:36px;height:36px;margin:0}
.dlseek-trigger{display:flex;align-items:center;gap:8px;width:calc(100% + 4px);height:42px;margin:0 -2px;padding:0 10px 0 8px;border:none;border-radius:12px;background:transparent;color:var(--dsw-alias-label-primary);font-family:inherit;font-size:14px;line-height:20px;text-align:left;cursor:pointer;overflow:hidden}
.dlseek-trigger:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent)}
.dlseek-trigger[aria-expanded="true"]{background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent)}
.dlseek-trigger:focus-visible,.dlseek-close:focus-visible,.dlseek-cancel:focus-visible,.dlseek-clear:focus-visible,.dlseek-retry:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dlseek-triggerIcon{flex:none;display:inline-flex;align-items:center;justify-content:center}
.dlseek-triggerLabel{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dlseek-triggerCount{flex:none;margin-left:auto;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:16px;font-variant-numeric:tabular-nums}
.dlseek-layerRail .dlseek-trigger{position:relative;justify-content:center;gap:0;width:36px;height:36px;margin:0;padding:0;border-radius:50%}
.dlseek-layerRail .dlseek-triggerBadge{position:absolute;top:1px;right:0;display:inline-flex;align-items:center;justify-content:center;min-width:16px;height:16px;padding:0 4px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-size:10px;font-weight:600;line-height:14px;font-variant-numeric:tabular-nums}
.dlseek-panel{position:fixed;isolation:isolate;z-index:30;display:flex;flex-direction:column;width:420px;max-width:calc(100vw - 24px);max-height:min(60vh,560px);overflow:hidden;border:0;border-radius:12px;color:var(--dsw-alias-label-primary);--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);box-shadow:var(--dsw-elevation-prominent);font-family:inherit;font-size:14px;line-height:20px}
.dlseek-panel::before{position:absolute;z-index:-1;inset:0;border-radius:inherit;background:var(--dsw-specific-menu);backdrop-filter:var(--dsw-menu-backdrop-filter);content:"";pointer-events:none}
.dlseek-panelHeader{flex:none;display:flex;align-items:flex-start;gap:8px;padding:12px 10px 10px 14px;border-bottom:.5px solid var(--dsw-alias-border-l1)}
.dlseek-panelHeading{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.dlseek-panelTitle{font-size:14px;font-weight:500;line-height:20px}
.dlseek-panelSummary{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;font-variant-numeric:tabular-nums}
.dlseek-close{flex:none;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;margin:-2px 0 0;padding:0;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.dlseek-close:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent);color:var(--dsw-alias-label-primary)}
.dlseek-panelBody{flex:1;min-height:0;overflow-y:auto;padding:4px 12px 12px;scrollbar-width:thin;scrollbar-color:var(--dsw-alias-border-l2) transparent}
.dlseek-note{margin:10px 2px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}
.dlseek-error{display:flex;align-items:flex-start;gap:8px;margin:10px 0 2px;padding:8px 10px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 35%,transparent);border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,transparent);color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px}
.dlseek-errorText{flex:1;min-width:0;word-break:break-word}
.dlseek-retry{flex:none;display:inline-flex;align-items:center;justify-content:center;min-height:24px;padding:0;border:none;background:transparent;color:var(--dsw-alias-brand-primary);font-family:inherit;font-size:12px;line-height:18px;text-decoration:underline;text-underline-offset:2px;cursor:pointer}
.dlseek-empty{display:flex;flex-direction:column;gap:6px;padding:18px 4px 14px}
.dlseek-emptyTitle{font-size:14px;font-weight:500;line-height:20px}
.dlseek-emptyHint{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}
.dlseek-section{margin-top:12px}
.dlseek-sectionHead{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px}
.dlseek-sectionTitle{color:var(--dsw-alias-label-secondary);font-size:11px;font-weight:500;line-height:16px;letter-spacing:.04em;text-transform:uppercase}
.dlseek-clear{flex:none;display:inline-flex;align-items:center;justify-content:center;min-height:24px;padding:0;border:none;background:transparent;color:var(--dsw-alias-brand-primary);font-family:inherit;font-size:12px;line-height:18px;cursor:pointer}
.dlseek-clear:disabled{color:var(--dsw-alias-label-secondary);opacity:.55;cursor:default}
.dlseek-tasks{display:flex;flex-direction:column;gap:8px;margin:0;padding:0;list-style:none}
.dlseek-task{display:flex;flex-direction:column;gap:6px;padding:10px;border:.5px solid var(--dsw-alias-border-l1);border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 2.5%,transparent)}
.dlseek-taskTop{display:flex;align-items:center;gap:8px;min-width:0}
.dlseek-taskName{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary);font-size:13px;font-weight:500;line-height:20px}
.dlseek-taskPercent{flex:none;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;font-variant-numeric:tabular-nums}
.dlseek-progress{position:relative;height:4px;overflow:hidden;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 11%,transparent)}
.dlseek-progress > span{display:block;height:100%;border-radius:inherit;background:var(--dsw-alias-brand-primary);transition:width .25s ease}
.dlseek-progressIndeterminate > span{position:absolute;top:0;bottom:0;left:-40%;width:40%;animation:dlseek-progress-slide 1.2s ease-in-out infinite}
@keyframes dlseek-progress-slide{0%{left:-40%}100%{left:100%}}
.dlseek-taskBottom{display:flex;align-items:center;gap:8px;min-width:0;min-height:20px}
.dlseek-status{flex:none;display:inline-flex;align-items:center;gap:4px;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px}
.dlseek-status::before{flex:none;width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-label-secondary);content:""}
.dlseek-status[data-status="downloading"]::before{background:var(--dsw-alias-brand-primary)}
.dlseek-status[data-status="completed"]::before{background:var(--dsw-alias-state-success-primary)}
.dlseek-status[data-status="failed"]::before{background:var(--dsw-alias-state-error-primary)}
.dlseek-taskMeta{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;font-variant-numeric:tabular-nums}
.dlseek-finishedMeta{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px}
.dlseek-taskError{color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px;word-break:break-word}
.dlseek-cancel{flex:none;display:inline-flex;align-items:center;justify-content:center;min-height:24px;padding:2px 8px;border:.5px solid var(--dsw-alias-border-l2);border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);font-family:inherit;font-size:11px;line-height:16px;cursor:pointer}
.dlseek-cancel:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent);color:var(--dsw-alias-label-primary)}
.dlseek-cancel:disabled{opacity:.5;cursor:default}
.dlseek-panelFoot{flex:none;display:flex;align-items:center;gap:6px;min-width:0;padding:8px 14px 10px;border-top:.5px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px}
.dlseek-footLabel{flex:none}
.dlseek-footPath{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px}
@media (prefers-reduced-motion: reduce){.dlseek-progress > span{transition:none}.dlseek-progressIndeterminate > span{left:0;width:100%;opacity:.4;animation:none}}
`;

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => {
          if (typeof document === 'undefined') return undefined;
          const style = document.createElement('style');
          style.setAttribute('data-plugin', 'download-seek');
          style.textContent = CSS;
          document.head.appendChild(style);
          return () => {
            style.remove();
          };
        }, 'download-seek: styles');

        ctx.effect(
          () => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }),
          'download-seek: dictionaries',
        );

        const store = createStore();
        ctx.effect(() => store.start(), 'download-seek: polling');

        const BoundFooterAction = props => h(FooterAction, { ...props, store });
        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action',
          id: 'download-seek',
          locale: NS,
        }, BoundFooterAction));
      },
    };
  },
});
