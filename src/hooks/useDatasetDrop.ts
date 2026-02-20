import { useEffect, useRef, useState } from 'react';
import { getCurrentWebview } from '@tauri-apps/api/webview';

interface UseDatasetDropReturn {
  panelRef: React.RefObject<HTMLDivElement>;
  isDragOver: boolean;
}

export function useDatasetDrop(onFoldersDropped: (paths: string[]) => void): UseDatasetDropReturn {
  const panelRef = useRef<HTMLDivElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  useEffect(() => {
    // cancelled is declared synchronously so cleanup always captures it,
    // even if the async IIFE hasn't finished awaiting yet (React StrictMode
    // double-invocation race condition fix — Decision 02-06).
    let cancelled = false;

    (async () => {
      const webview = getCurrentWebview();
      const unlistenFn = await webview.onDragDropEvent((event) => {
        if (cancelled) return; // Guard against stale listener after cleanup

        const { type } = event.payload;

        if (type === 'over') {
          setIsDragOver(true);
        } else if (type === 'leave') {
          setIsDragOver(false);
        } else if (type === 'drop') {
          setIsDragOver(false);
          const paths = event.payload.paths as string[];
          if (!Array.isArray(paths)) return;

          // Datasets are directories — accept all dropped paths (no extension filter)
          if (paths.length > 0) {
            onFoldersDropped(paths);
          }
        }
      });

      // If cleanup already ran while we were awaiting, immediately unlisten
      // so the leaked listener is removed even though cleanup already returned.
      if (cancelled) {
        unlistenFn();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [onFoldersDropped]);

  return { panelRef, isDragOver };
}
