import { useEffect, useRef, useState } from 'react';
import { getCurrentWebview } from '@tauri-apps/api/webview';

// Allowed model file extensions (case-insensitive)
const MODEL_EXTENSIONS = /\.(pt|pth|onnx|safetensors)$/i;

interface UseModelDropReturn {
  panelRef: React.RefObject<HTMLDivElement>;
  isDragOver: boolean;
}

export function useModelDrop(onFilesDropped: (paths: string[]) => void): UseModelDropReturn {
  const panelRef = useRef<HTMLDivElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  useEffect(() => {
    // cancelled is declared synchronously so cleanup always captures it,
    // even if the async IIFE hasn't finished awaiting yet (React StrictMode
    // double-invocation race condition fix).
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

          // Filter to only recognized model file extensions
          const validPaths = paths.filter((p) => MODEL_EXTENSIONS.test(p));
          if (validPaths.length > 0) {
            onFilesDropped(validPaths);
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
  }, [onFilesDropped]);

  return { panelRef, isDragOver };
}
