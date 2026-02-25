import { useState, useEffect, useRef } from 'react';
import { SIDECAR_URL } from '../lib/sidecar';
import type {
  RunMetrics,
  PerClassMetric,
  SamplePrediction,
} from '../lib/runs';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface RunProgressState {
  status: 'idle' | 'running' | 'complete' | 'cancelled' | 'error';
  progress: number;
  batchesDone: number;
  totalBatches: number;
  etaSeconds: number | null;
  samplesPerSec: number | null;
  gpuMemoryMb: { allocated_mb: number; peak_mb: number } | null;
  cpuPercent: number | null;
  ramMb: number | null;
  liveMetrics: { accuracy: number } | null;
  finalMetrics: RunMetrics | null;
  perClass: PerClassMetric[] | null;
  confusionMatrix: number[][] | null;
  predictions: SamplePrediction[] | null;
  durationSecs: number | null;
  error: string | null;
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

/**
 * Connects to the SSE inference progress stream for a given run ID.
 *
 * Mirrors the useDownloadProgress hook pattern:
 * - EventSource with named event listeners
 * - retryCount with 3 retries on connection-level errors
 * - isMountedRef cleanup on unmount
 * - Error discrimination via typeof event.data === 'string'
 *
 * Automatically closes the connection on complete/error/unmount.
 */
export function useRunProgress(runId: string | null): RunProgressState {
  const [state, setState] = useState<RunProgressState>({
    status: 'idle',
    progress: 0,
    batchesDone: 0,
    totalBatches: 0,
    etaSeconds: null,
    samplesPerSec: null,
    gpuMemoryMb: null,
    cpuPercent: null,
    ramMb: null,
    liveMetrics: null,
    finalMetrics: null,
    perClass: null,
    confusionMatrix: null,
    predictions: null,
    durationSecs: null,
    error: null,
  });

  const esRef = useRef<EventSource | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;

    if (!runId) {
      // Reset to idle when runId is cleared
      setState({
        status: 'idle',
        progress: 0,
        batchesDone: 0,
        totalBatches: 0,
        etaSeconds: null,
        samplesPerSec: null,
        gpuMemoryMb: null,
        cpuPercent: null,
        ramMb: null,
        liveMetrics: null,
        finalMetrics: null,
        perClass: null,
        confusionMatrix: null,
        predictions: null,
        durationSecs: null,
        error: null,
      });
      return;
    }

    // Mark as running immediately when runId is provided
    setState((prev) => ({ ...prev, status: 'running' }));

    const url = `${SIDECAR_URL}/runs/${runId}/stream`;
    const es = new EventSource(url);
    esRef.current = es;

    let retryCount = 0;

    // Progress events — batch-level stats + hardware utilization
    es.addEventListener('progress', (event: MessageEvent) => {
      if (!isMountedRef.current) return;
      retryCount = 0; // Reset on successful event
      try {
        const data = JSON.parse(event.data) as {
          batches_done?: number;
          total_batches?: number;
          progress?: number;
          eta_seconds?: number;
          samples_per_sec?: number;
          gpu_memory_mb?: { allocated_mb: number; peak_mb: number };
          cpu_percent?: number;
          ram_mb?: number;
          live_metrics?: { accuracy: number };
        };
        setState((prev) => ({
          ...prev,
          status: 'running',
          batchesDone: data.batches_done ?? prev.batchesDone,
          totalBatches: data.total_batches ?? prev.totalBatches,
          progress: data.progress ?? prev.progress,
          etaSeconds: data.eta_seconds ?? prev.etaSeconds,
          samplesPerSec: data.samples_per_sec ?? prev.samplesPerSec,
          gpuMemoryMb: data.gpu_memory_mb ?? prev.gpuMemoryMb,
          cpuPercent: data.cpu_percent ?? prev.cpuPercent,
          ramMb: data.ram_mb ?? prev.ramMb,
          liveMetrics: data.live_metrics ?? prev.liveMetrics,
        }));
      } catch {
        // Ignore parse errors — progress will show stale values
      }
    });

    // Complete event — final metrics from inference engine
    es.addEventListener('complete', (event: MessageEvent) => {
      if (!isMountedRef.current) return;
      retryCount = 0;
      try {
        const data = JSON.parse(event.data) as {
          metrics?: RunMetrics;
          per_class?: PerClassMetric[];
          confusion_matrix?: number[][];
          predictions?: SamplePrediction[];
          duration_secs?: number;
        };
        setState((prev) => ({
          ...prev,
          status: 'complete',
          progress: 100,
          finalMetrics: data.metrics ?? null,
          perClass: data.per_class ?? null,
          confusionMatrix: data.confusion_matrix ?? null,
          predictions: data.predictions ?? null,
          durationSecs: data.duration_secs ?? null,
          error: null,
        }));
      } catch {
        setState((prev) => ({ ...prev, status: 'complete', progress: 100 }));
      }
      es.close();
    });

    // Heartbeat — backend emits periodically to keep SSE connection alive.
    // Resets retryCount to prevent premature stream closure on long-running runs.
    es.addEventListener('heartbeat', (event: MessageEvent) => {
      if (!isMountedRef.current) return;
      retryCount = 0; // Reset on successful event
      void event;
    });

    // Server-sent error events (inference actually failed on backend).
    // Connection-level errors also fire this event but have no .data —
    // guard on typeof before parsing to avoid false es.close() on transient
    // network hiccups that EventSource would otherwise auto-recover from.
    es.addEventListener('error', (event: Event) => {
      if (!isMountedRef.current) return;
      const me = event as MessageEvent;
      if (typeof me.data === 'string') {
        // Server-sent error event — inference actually failed on the backend
        try {
          const data = JSON.parse(me.data) as { message?: string; error?: string };
          setState((prev) => ({
            ...prev,
            status: 'error',
            error: data.message ?? data.error ?? 'Inference failed',
          }));
        } catch {
          setState((prev) => ({
            ...prev,
            status: 'error',
            error: 'Inference failed',
          }));
        }
        es.close();
      }
      // Connection-level errors have no .data — let EventSource auto-reconnect
    });

    // Connection-level error handler with retry limit.
    // EventSource auto-reconnects on transient failures; give up after 3 consecutive
    // failures to avoid permanently hanging in a reconnect loop.
    es.onerror = () => {
      if (!isMountedRef.current) return;
      retryCount++;
      if (retryCount > 3) {
        setState((prev) => ({
          ...prev,
          status: 'error',
          error: 'Connection to inference stream lost',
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
  }, [runId]); // eslint-disable-line react-hooks/exhaustive-deps

  return state;
}
