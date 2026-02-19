import { useState, useEffect, useCallback } from 'react';
import { Model, loadModel, listModels, deleteModel, updateModel } from '../lib/models';

interface UseModelRegistryReturn {
  models: Model[];
  loading: boolean;
  error: string | null;
  selectedModelId: string | null;
  selectModel: (id: string | null) => void;
  loadModelFile: (filePath: string, hubRepoId?: string) => Promise<void>;
  removeModel: (id: string) => Promise<void>;
  updateModelEntry: (id: string, displayName?: string, tags?: string[]) => Promise<void>;
  refreshModels: () => Promise<void>;
}

export function useModelRegistry(): UseModelRegistryReturn {
  const [models, setModels] = useState<Model[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);

  // Sort by created_at DESC (most recently loaded first)
  function sortModels(list: Model[]): Model[] {
    return [...list].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }

  const refreshModels = useCallback(async () => {
    try {
      const list = await listModels();
      setModels(sortModels(list));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  // Fetch model list on mount
  useEffect(() => {
    (async () => {
      setLoading(true);
      await refreshModels();
      setLoading(false);
    })();
  }, [refreshModels]);

  const loadModelFile = useCallback(async (filePath: string, hubRepoId?: string) => {
    setError(null);
    const model = await loadModel(filePath, hubRepoId);
    setModels((prev) => sortModels([...prev, model]));
    setSelectedModelId(model.id);
  }, []);

  const removeModel = useCallback(async (id: string) => {
    await deleteModel(id);
    setModels((prev) => prev.filter((m) => m.id !== id));
    setSelectedModelId((prev) => (prev === id ? null : prev));
  }, []);

  const selectModel = useCallback((id: string | null) => {
    setSelectedModelId(id);
  }, []);

  const updateModelEntry = useCallback(
    async (id: string, displayName?: string, tags?: string[]) => {
      // Capture current state for rollback on failure
      const previous = models;
      try {
        const updated = await updateModel(id, displayName, tags);
        setModels((prev) =>
          sortModels(prev.map((m) => (m.id === id ? updated : m))),
        );
      } catch (err) {
        // Rollback to previous state on backend failure
        setModels(previous);
        throw err; // Re-throw so callers can handle (e.g. revert local UI state)
      }
    },
    [models],
  );

  return {
    models,
    loading,
    error,
    selectedModelId,
    selectModel,
    loadModelFile,
    removeModel,
    updateModelEntry,
    refreshModels,
  };
}
