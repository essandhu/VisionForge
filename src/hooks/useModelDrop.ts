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
    let unlisten: (() => void) | undefined;

    (async () => {
      const webview = getCurrentWebview();
      unlisten = await webview.onDragDropEvent((event) => {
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
    })();

    return () => {
      unlisten?.();
    };
  }, [onFilesDropped]);

  return { panelRef, isDragOver };
}
