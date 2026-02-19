import { useState, useCallback, useRef } from 'react';
import { sidecarGet } from '../lib/sidecar';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface HubModelFile {
  name: string;
  size: number | null;
}

export interface HubModel {
  id: string;
  author: string | null;
  downloads: number;
  likes: number;
  pipeline_tag: string | null;
  tags: string[];
  library_name: string | null;
  last_modified: string | null;
  files: HubModelFile[];
}

interface UseHubSearchReturn {
  query: string;
  setQuery: (q: string) => void;
  results: HubModel[];
  loading: boolean;
  error: string | null;
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

const DEBOUNCE_MS = 300;

/**
 * Debounced HuggingFace Hub search hook.
 *
 * Updates query immediately (for controlled input), triggers search after
 * 300ms of inactivity. Uses sidecarGet to call the /hub/search endpoint.
 */
export function useHubSearch(): UseHubSearchReturn {
  const [query, setQueryState] = useState('');
  const [results, setResults] = useState<HubModel[]>([]);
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
        const data = await sidecarGet<HubModel[]>(`/hub/search?query=${encoded}&limit=20`);
        setResults(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, DEBOUNCE_MS);
  }, []);

  return { query, setQuery, results, loading, error };
}
