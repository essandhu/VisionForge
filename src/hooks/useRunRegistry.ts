import { useState, useEffect } from 'react';
import { SIDECAR_URL } from '../lib/sidecar';
import {
  listRuns,
  startRun,
  deleteRun,
  type Run,
} from '../lib/runs';
import type { Model } from '../lib/models';
import type { Dataset } from '../lib/datasets';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface UseRunRegistryReturn {
  runs: Run[];
  loading: boolean;
  /** ID of the run currently executing inference (SSE stream is live). */
  activeRunId: string | null;
  /** ID of the run selected for viewing results. */
  selectedRunId: string | null;
  startBenchmarkRun: (
    modelId: string,
    datasetId: string,
    displayName?: string,
    batchSize?: number,
    device?: string,
  ) => Promise<Run>;
  cancelRun: (runId: string) => Promise<void>;
  selectRun: (id: string | null) => void;
  deleteRunEntry: (id: string) => Promise<void>;
  refreshRuns: () => Promise<void>;
  setActiveRunId: (id: string | null) => void;
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

/**
 * Manages the full run lifecycle: CRUD state, active run tracking, and
 * result selection. Accepts models and datasets so display names can be
 * resolved without extra fetches.
 *
 * Patterns:
 * - Optimistic local state updates (immediate UI response)
 * - startRun / listRuns / deleteRun from src/lib/runs.ts (Tauri invoke wrappers)
 * - cancelRun POSTs to sidecar /runs/{id}/cancel via fetch (sidecar-only endpoint)
 */
export function useRunRegistry(
  _models: Model[],
  _datasets: Dataset[],
): UseRunRegistryReturn {
  const [runs, setRuns] = useState<Run[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);

  // Load all runs from the database on mount
  useEffect(() => {
    void refreshRuns();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function refreshRuns(): Promise<void> {
    setLoading(true);
    try {
      const fetched = await listRuns();
      setRuns(fetched);
    } catch (err) {
      console.error('[useRunRegistry] Failed to load runs:', err);
    } finally {
      setLoading(false);
    }
  }

  async function startBenchmarkRun(
    modelId: string,
    datasetId: string,
    displayName?: string,
    batchSize?: number,
    device?: string,
  ): Promise<Run> {
    const run = await startRun(modelId, datasetId, displayName, batchSize, device);
    // Optimistically add the new stub run to the local list
    setRuns((prev) => [run, ...prev]);
    setActiveRunId(run.id);
    return run;
  }

  async function cancelRun(runId: string): Promise<void> {
    try {
      // Cancel endpoint is sidecar-only (no Tauri command) — POST via fetch
      const url = `${SIDECAR_URL}/runs/${runId}/cancel`;
      await fetch(url, { method: 'DELETE' });
    } catch (err) {
      console.error('[useRunRegistry] Cancel request failed:', err);
      // Non-fatal — the SSE stream will signal cancelled status
    }
    // Optimistically update local state
    setRuns((prev) =>
      prev.map((r) => (r.id === runId ? { ...r, status: 'cancelled' as const } : r)),
    );
  }

  function selectRun(id: string | null): void {
    setSelectedRunId(id);
  }

  async function deleteRunEntry(id: string): Promise<void> {
    await deleteRun(id);
    // Remove from local state
    setRuns((prev) => prev.filter((r) => r.id !== id));
    // Clear selection if the deleted run was selected
    if (selectedRunId === id) setSelectedRunId(null);
    if (activeRunId === id) setActiveRunId(null);
  }

  return {
    runs,
    loading,
    activeRunId,
    selectedRunId,
    startBenchmarkRun,
    cancelRun,
    selectRun,
    deleteRunEntry,
    refreshRuns,
    setActiveRunId,
  };
}
