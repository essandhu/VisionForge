import { invoke } from '@tauri-apps/api/core';

// ---------------------------------------------------------------------------
// Core run record — matches the SQLite runs table schema
// ---------------------------------------------------------------------------

export interface Run {
  id: string;
  display_name: string;
  model_id: string;
  dataset_id: string;
  status: 'running' | 'complete' | 'cancelled' | 'error';
  task_type: 'classification' | 'detection';
  batch_size: number;
  device: string;
  progress: number;
  batches_done: number;
  total_batches: number;
  metrics: RunMetrics;
  per_class: PerClassMetric[];
  confusion_matrix: number[][];
  predictions: SamplePrediction[];
  started_at: string;
  completed_at: string | null;
  duration_secs: number | null;
}

// ---------------------------------------------------------------------------
// Metrics types
// ---------------------------------------------------------------------------

export interface RunMetrics {
  accuracy?: number;
  precision?: number;
  recall?: number;
  f1?: number;
  map?: number;
  map_50?: number;
  map_75?: number;
  mean_iou?: number;
  [key: string]: number | undefined;
}

export interface PerClassMetric {
  class_name: string;
  class_index: number;
  precision: number;
  recall: number;
  f1: number;
  support: number;
}

export interface SamplePrediction {
  sample_index: number;
  true_class: number;
  pred_class: number;
  confidence: number;
}

// ---------------------------------------------------------------------------
// SSE progress event — emitted by the sidecar during inference
// ---------------------------------------------------------------------------

export interface RunProgressEvent {
  type: 'progress' | 'complete' | 'error' | 'heartbeat';
  run_id: string;
  // Progress event fields
  batches_done?: number;
  total_batches?: number;
  progress?: number;
  eta_seconds?: number;
  samples_per_sec?: number;
  gpu_memory_mb?: { allocated_mb: number; peak_mb: number };
  cpu_percent?: number;
  ram_mb?: number;
  live_metrics?: { accuracy: number };
  // Complete event fields
  metrics?: RunMetrics;
  per_class?: PerClassMetric[];
  confusion_matrix?: number[][];
  predictions?: SamplePrediction[];
  duration_secs?: number;
  // Error event fields
  error?: string;
}

// ---------------------------------------------------------------------------
// Tauri invoke wrappers
// ---------------------------------------------------------------------------

/**
 * Start a new benchmark run.
 * Inserts a stub run record in SQLite via Rust, then notifies the sidecar.
 * Returns the run record immediately — connect to SSE stream for progress.
 */
export async function startRun(
  modelId: string,
  datasetId: string,
  displayName?: string,
  batchSize?: number,
  device?: string,
): Promise<Run> {
  return invoke<Run>('start_run', {
    modelId,
    datasetId,
    displayName: displayName ?? null,
    batchSize: batchSize ?? null,
    device: device ?? null,
  });
}

/** Return all runs from the database, newest first. */
export async function listRuns(): Promise<Run[]> {
  return invoke<Run[]>('list_runs');
}

/** Return a single run by ID. */
export async function getRun(id: string): Promise<Run> {
  return invoke<Run>('get_run', { id });
}

/** Delete a run by ID. */
export async function deleteRun(id: string): Promise<{ deleted: boolean; id: string }> {
  return invoke('delete_run', { id });
}

/**
 * Persist final benchmark results to SQLite.
 * Called by the frontend after receiving a `complete` or `cancelled` SSE event.
 * Metrics, perClass, confusionMatrix, and predictions are JSON-serialised
 * strings so Rust can store them directly without serde type gymnastics.
 */
export async function updateRunStatus(
  id: string,
  status: Run['status'],
  metrics: RunMetrics,
  perClass: PerClassMetric[],
  confusionMatrix: number[][],
  predictions: SamplePrediction[],
  durationSecs: number | null,
): Promise<Run> {
  return invoke<Run>('update_run_status', {
    id,
    status,
    metrics: JSON.stringify(metrics),
    perClass: JSON.stringify(perClass),
    confusionMatrix: JSON.stringify(confusionMatrix),
    predictions: JSON.stringify(predictions),
    durationSecs,
  });
}

// ---------------------------------------------------------------------------
// Formatting utilities
// ---------------------------------------------------------------------------

/**
 * Format a duration in seconds to a human-readable string.
 * Examples: 65 -> "1m 5s", 3661 -> "1h 1m", 45 -> "45s"
 */
export function formatDuration(secs: number): string {
  const totalSeconds = Math.round(secs);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}s`;
}
