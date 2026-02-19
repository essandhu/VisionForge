import { useState, useEffect, useRef } from 'react';
import { SIDECAR_URL } from '../lib/sidecar';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type DownloadStatus = 'idle' | 'downloading' | 'complete' | 'error';

interface DownloadProgressState {
  progress: number;
  downloadedBytes: number;
  totalBytes: number;
  status: DownloadStatus;
  error: string | null;
  downloadedPath: string | null;
}

interface UseDownloadProgressReturn extends DownloadProgressState {}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

/**
 * Connects to the SSE download progress stream for a given job_id.
 *
 * Opens an EventSource to GET /hub/download/{jobId}/stream.
 * Automatically closes the connection on complete/error or unmount.
 *
 * Follows the same EventSource pattern as useSidecarHealth.
 */
export function useDownloadProgress(jobId: string | null): UseDownloadProgressReturn {
  const [state, setState] = useState<DownloadProgressState>({
    progress: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    status: 'idle',
    error: null,
    downloadedPath: null,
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
      });
      return;
    }

    // Mark as downloading immediately
    setState((prev) => ({ ...prev, status: 'downloading' }));

    const url = `${SIDECAR_URL}/hub/download/${jobId}/stream`;
    const es = new EventSource(url);
    esRef.current = es;

    // Progress events
    es.addEventListener('progress', (event: MessageEvent) => {
      if (!isMountedRef.current) return;
      try {
        const data = JSON.parse(event.data) as {
          progress: number;
          downloaded_bytes: number;
          total_bytes: number;
        };
        setState((prev) => ({
          ...prev,
          status: 'downloading',
          progress: data.progress,
          downloadedBytes: data.downloaded_bytes,
          totalBytes: data.total_bytes,
        }));
      } catch {
        // Ignore parse errors
      }
    });

    // Complete event
    es.addEventListener('complete', (event: MessageEvent) => {
      if (!isMountedRef.current) return;
      try {
        const data = JSON.parse(event.data) as { path: string };
        setState((prev) => ({
          ...prev,
          status: 'complete',
          progress: 100,
          downloadedPath: data.path,
          error: null,
        }));
      } catch {
        setState((prev) => ({ ...prev, status: 'complete', progress: 100 }));
      }
      es.close();
    });

    // Error event (SSE message with event type "error")
    es.addEventListener('error', (event: MessageEvent) => {
      if (!isMountedRef.current) return;
      try {
        const data = JSON.parse(event.data) as { message: string };
        setState((prev) => ({
          ...prev,
          status: 'error',
          error: data.message,
        }));
      } catch {
        setState((prev) => ({
          ...prev,
          status: 'error',
          error: 'Download failed',
        }));
      }
      es.close();
    });

    // EventSource connection error (network level)
    es.onerror = () => {
      if (!isMountedRef.current) return;
      setState((prev) => ({
        ...prev,
        status: 'error',
        error: 'Connection to download stream lost',
      }));
      es.close();
    };

    return () => {
      isMountedRef.current = false;
      if (esRef.current) {
        esRef.current.close();
        esRef.current = null;
      }
    };
  }, [jobId]);

  return state;
}
