import { useState, useEffect, useRef } from 'react';
import { SIDECAR_URL } from '../lib/sidecar';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type DownloadStatus = 'idle' | 'downloading' | 'processing' | 'complete' | 'error';

interface DownloadProgressState {
  progress: number;
  downloadedBytes: number;
  totalBytes: number;
  status: DownloadStatus;
  error: string | null;
  downloadedPath: string | null;
  /** For dataset downloads — the detected annotation format (e.g. "coco", "imagenet") */
  detectedFormat: string | null;
}

interface UseDownloadProgressReturn extends DownloadProgressState {}

/** Options for customizing the SSE stream connection. */
export interface UseDownloadProgressOptions {
  /**
   * Custom SSE stream URL builder.
   * If not provided, defaults to the model hub stream: /hub/download/{jobId}/stream
   */
  streamUrlBuilder?: (jobId: string) => string;
  /**
   * Key to use for the completed file/directory path in the SSE complete event data.
   * Model downloads use "path"; dataset downloads use "root_path".
   * Defaults to "path".
   */
  completePathKey?: string;
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

/**
 * Connects to the SSE download progress stream for a given job_id.
 *
 * Supports both model downloads (/hub/download/{jobId}/stream) and dataset
 * downloads (/hub/datasets/download/{jobId}/stream) via the options parameter.
 *
 * Automatically closes the connection on complete/error or unmount.
 *
 * Follows the same EventSource pattern as useSidecarHealth.
 */
export function useDownloadProgress(
  jobId: string | null,
  options: UseDownloadProgressOptions = {},
): UseDownloadProgressReturn {
  const {
    streamUrlBuilder = (id: string) => `${SIDECAR_URL}/hub/download/${id}/stream`,
    completePathKey = 'path',
  } = options;

  const [state, setState] = useState<DownloadProgressState>({
    progress: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    status: 'idle',
    error: null,
    downloadedPath: null,
    detectedFormat: null,
  });

  const esRef = useRef<EventSource | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;

    if (!jobId) {
      // Reset state when jobId is cleared
      setState({
        progress: 0,
        downloadedBytes: 0,
        totalBytes: 0,
        status: 'idle',
        error: null,
        downloadedPath: null,
        detectedFormat: null,
      });
      return;
    }

    // Mark as downloading immediately
    setState((prev) => ({ ...prev, status: 'downloading' }));

    const url = streamUrlBuilder(jobId);
    const es = new EventSource(url);
    esRef.current = es;

    let retryCount = 0;

    // Progress events — handles both model (downloaded_bytes/total_bytes) and
    // dataset (status/message/progress) event shapes
    es.addEventListener('progress', (event: MessageEvent) => {
      if (!isMountedRef.current) return;
      retryCount = 0; // Reset on successful event — prevents stale exhaustion
      try {
        const data = JSON.parse(event.data) as {
          progress?: number;
          downloaded_bytes?: number;
          total_bytes?: number;
          status?: string;
          message?: string;
        };
        const newStatus = data.status === 'processing' ? 'processing' : 'downloading';
        setState((prev) => ({
          ...prev,
          status: newStatus,
          progress: data.progress ?? prev.progress,
          downloadedBytes: data.downloaded_bytes ?? prev.downloadedBytes,
          totalBytes: data.total_bytes ?? prev.totalBytes,
        }));
      } catch {
        // Ignore parse errors
      }
    });

    // Complete event
    es.addEventListener('complete', (event: MessageEvent) => {
      if (!isMountedRef.current) return;
      retryCount = 0; // Reset on successful event — prevents stale exhaustion
      try {
        const data = JSON.parse(event.data) as Record<string, unknown>;
        const downloadedPath = (data[completePathKey] as string) ?? null;
        const detectedFormat = (data['detected_format'] as string) ?? null;
        setState((prev) => ({
          ...prev,
          status: 'complete',
          progress: 100,
          downloadedPath,
          detectedFormat,
          error: null,
        }));
      } catch {
        setState((prev) => ({ ...prev, status: 'complete', progress: 100 }));
      }
      es.close();
    });

    // Heartbeat event — backend emits every 15s during blocking load_dataset().
    // Resets retryCount to prevent premature stream closure, then silently ignored.
    es.addEventListener('heartbeat', (event: MessageEvent) => {
      if (!isMountedRef.current) return;
      retryCount = 0; // Reset on successful event — prevents stale exhaustion
      // Heartbeat keeps the connection alive; no state update needed
      void event;
    });

    // Server-sent error events (download actually failed on backend).
    // Connection-level errors also fire this event but have no .data property —
    // guard on typeof before parsing so we never call es.close() on transient
    // network hiccups that EventSource would otherwise auto-recover from.
    es.addEventListener('error', (event: Event) => {
      if (!isMountedRef.current) return;
      const me = event as MessageEvent;
      if (typeof me.data === 'string') {
        // Server-sent error event — the download actually failed on the backend
        try {
          const data = JSON.parse(me.data) as { message?: string; error?: string };
          setState((prev) => ({
            ...prev,
            status: 'error',
            error: data.message ?? data.error ?? 'Download failed',
          }));
        } catch {
          setState((prev) => ({
            ...prev,
            status: 'error',
            error: 'Download failed',
          }));
        }
        es.close();
      }
      // Connection-level errors have no .data — let EventSource auto-reconnect
    });

    // Connection-level error handler with retry limit.
    // EventSource auto-reconnects on transient failures; we only give up after
    // 3 consecutive failures to avoid permanently hanging in a reconnect loop.
    es.onerror = () => {
      if (!isMountedRef.current) return;
      retryCount++;
      if (retryCount > 3) {
        setState((prev) => ({
          ...prev,
          status: 'error',
          error: 'Connection to download stream lost',
        }));
        es.close();
      }
      // Otherwise: EventSource will auto-reconnect
    };

    return () => {
      isMountedRef.current = false;
      if (esRef.current) {
        esRef.current.close();
        esRef.current = null;
      }
    };
  }, [jobId]); // eslint-disable-line react-hooks/exhaustive-deps

  return state;
}
