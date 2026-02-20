import { useState, useCallback, useRef } from 'react';
import { sidecarGet } from '../lib/sidecar';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface HubDataset {
  id: string;
  author: string | null;
  downloads: number;
  tags: string[];
  task_categories: string[];
  last_modified: string | null;
}

export interface DatasetInfo {
  repo_id: string;
  description: string | null;
  features: Record<string, unknown> | null;
  configs: string[];
  splits: Array<{ name: string; num_examples: number | null }>;
  detected_format: string;
}

interface UseHubDatasetSearchReturn {
  query: string;
  setQuery: (q: string) => void;
  results: HubDataset[];
  loading: boolean;
  error: string | null;
  fetchDatasetInfo: (repoId: string) => Promise<DatasetInfo>;
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

const DEBOUNCE_MS = 300;

/**
 * Debounced HuggingFace Datasets Hub search hook.
 *
 * Updates query immediately (for controlled input), triggers search after
 * 300ms of inactivity. Uses sidecarGet to call the /hub/datasets/search endpoint.
 *
 * Also exports fetchDatasetInfo for retrieving dataset splits and format info
 * without downloading the full dataset.
 */
export function useHubDatasetSearch(): UseHubDatasetSearchReturn {
  const [query, setQueryState] = useState('');
  const [results, setResults] = useState<HubDataset[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setQuery = useCallback((q: string) => {
    setQueryState(q);

    // Cancel previous debounce timer
    if (debounceRef.current !== null) {
      clearTimeout(debounceRef.current);
    }

    // Clear results if query is empty
    if (!q.trim()) {
      setResults([]);
      setLoading(false);
      setError(null);
      return;
    }

    // Schedule debounced search
    debounceRef.current = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const encoded = encodeURIComponent(q.trim());
        const data = await sidecarGet<HubDataset[]>(
          `/hub/datasets/search?query=${encoded}&limit=20`,
        );
        setResults(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, DEBOUNCE_MS);
  }, []);

  const fetchDatasetInfo = useCallback(async (repoId: string): Promise<DatasetInfo> => {
    const encoded = repoId
      .split('/')
      .map(encodeURIComponent)
      .join('/');
    return sidecarGet<DatasetInfo>(`/hub/datasets/${encoded}/info`);
  }, []);

  return { query, setQuery, results, loading, error, fetchDatasetInfo };
}
