import { useState, useEffect, useCallback } from 'react';
import { Dataset, loadDataset, listDatasets, deleteDataset } from '../lib/datasets';
import { sidecarPost } from '../lib/sidecar';

interface UseDatasetRegistryReturn {
  datasets: Dataset[];
  loading: boolean;
  error: string | null;
  selectedDatasetId: string | null;
  selectDataset: (id: string | null) => void;
  loadDatasetFolder: (rootPath: string, hubRepoId?: string) => Promise<void>;
  removeDataset: (id: string) => Promise<void>;
  refreshDatasets: () => Promise<void>;
}

export function useDatasetRegistry(): UseDatasetRegistryReturn {
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string | null>(null);

  // Sort by created_at DESC (most recently loaded first)
  function sortDatasets(list: Dataset[]): Dataset[] {
    return [...list].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }

  const refreshDatasets = useCallback(async () => {
    try {
      const list = await listDatasets();
      setDatasets(sortDatasets(list));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  // Fetch dataset list on mount
  useEffect(() => {
    (async () => {
      setLoading(true);
      await refreshDatasets();
      setLoading(false);
    })();
  }, [refreshDatasets]);

  const loadDatasetFolder = useCallback(async (rootPath: string, hubRepoId?: string) => {
    setError(null);
    const dataset = await loadDataset(rootPath, hubRepoId);
    setDatasets((prev) => sortDatasets([...prev, dataset]));
    setSelectedDatasetId(dataset.id);
  }, []);

  const removeDataset = useCallback(async (id: string) => {
    await deleteDataset(id);
    setDatasets((prev) => prev.filter((d) => d.id !== id));
    setSelectedDatasetId((prev) => (prev === id ? null : prev));
  }, []);

  const selectDataset = useCallback((id: string | null) => {
    setSelectedDatasetId(id);  // Optimistic — update UI immediately
    if (id) {
      // Fire-and-forget cache warm-up — do NOT await
      const dataset = datasets.find((d) => d.id === id);
      if (dataset) {
        sidecarPost('/datasets/inspect', {
          root_path: dataset.root_path,
          dataset_id: dataset.id,
        }).catch(() => {
          // Ignore — DatasetBrowser will show empty state if cache is still cold
        });
      }
    }
  }, [datasets]);

  return {
    datasets,
    loading,
    error,
    selectedDatasetId,
    selectDataset,
    loadDatasetFolder,
    removeDataset,
    refreshDatasets,
  };
}
