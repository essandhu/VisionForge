import { useState, useCallback } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import { Model } from '../../lib/models';
import { useModelDrop } from '../../hooks/useModelDrop';
import { ModelList } from './ModelList';
import { DiskUsageSummary } from './DiskUsageSummary';
import { HubSearchModal } from './HubSearchModal';

interface ModelRegistryPanelProps {
  models: Model[];
  loading: boolean;
  selectedModelId: string | null;
  onSelectModel: (id: string | null) => void;
  onLoadModelFile: (filePath: string, hubRepoId?: string) => Promise<void>;
  onRemoveModel: (id: string) => Promise<void>;
}

export function ModelRegistryPanel({
  models,
  loading,
  selectedModelId,
  onSelectModel,
  onLoadModelFile,
  onRemoveModel,
}: ModelRegistryPanelProps) {
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isHubOpen, setIsHubOpen] = useState(false);

  // Handle files dropped onto the panel
  const handleFilesDropped = useCallback(
    async (paths: string[]) => {
      setLoadError(null);
      for (const path of paths) {
        try {
          setIsLoading(true);
          await onLoadModelFile(path);
        } catch (err) {
          setLoadError(err instanceof Error ? err.message : String(err));
        } finally {
          setIsLoading(false);
        }
      }
    },
    [onLoadModelFile],
  );

  const { panelRef, isDragOver } = useModelDrop(handleFilesDropped);

  async function handleLoadButtonClick() {
    setLoadError(null);
    try {
      const selected = await open({
        multiple: false,
        filters: [
          {
            name: 'Model files',
            extensions: ['pt', 'pth', 'onnx', 'safetensors'],
          },
        ],
      });
      if (!selected) return; // user cancelled

      // open() returns string or null when multiple: false
      const filePath = typeof selected === 'string' ? selected : selected;
      if (typeof filePath !== 'string') return;

      setIsLoading(true);
      await onLoadModelFile(filePath);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsLoading(false);
    }
  }

  const handleHubDownloadComplete = useCallback(
    async (filePath: string, repoId: string) => {
      setLoadError(null);
      try {
        setIsLoading(true);
        await onLoadModelFile(filePath, repoId);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : String(err));
      } finally {
        setIsLoading(false);
      }
    },
    [onLoadModelFile],
  );

  const isEmpty = !loading && models.length === 0;

  return (
    <div
      ref={panelRef}
      className={`relative flex flex-col h-full bg-gray-900 border-r border-gray-800 transition-colors ${
        isDragOver ? 'border-blue-500 bg-gray-800/80' : ''
      }`}
    >
      {/* Drag-over overlay */}
      {isDragOver && (
        <div className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none">
          <div className="border-2 border-dashed border-blue-400 rounded-xl px-6 py-4 bg-gray-900/80 backdrop-blur-sm">
            <p className="text-blue-300 text-sm font-medium text-center">Drop model file here</p>
          </div>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex items-center justify-between px-3 py-2.5 border-b border-gray-800 flex-shrink-0">
        <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
          Model Registry
        </span>
        <div className="flex items-center gap-1.5">
          {/* HuggingFace Hub button */}
          <button
            onClick={() => setIsHubOpen(true)}
            disabled={isLoading}
            className="flex items-center gap-1 px-2 py-1 text-xs bg-orange-700 hover:bg-orange-600 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded transition-colors"
            title="Search HuggingFace Hub"
          >
            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M9 19l3 3m0 0l3-3m-3 3V10" />
            </svg>
            HuggingFace
          </button>

          {/* Load local model button */}
          <button
            onClick={handleLoadButtonClick}
            disabled={isLoading}
            className="flex items-center gap-1 px-2 py-1 text-xs bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded transition-colors"
            title="Load model file"
          >
            {isLoading ? (
              <svg className="w-3 h-3 animate-spin" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4l3-3-3-3v4a8 8 0 00-8 8h4z" />
              </svg>
            ) : (
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
            )}
            Load Model
          </button>
        </div>
      </div>

      {/* Inline error message */}
      {loadError && (
        <div className="mx-2 mt-2 flex items-start gap-2 bg-red-950/40 border border-red-800/50 rounded-lg px-3 py-2 flex-shrink-0">
          <svg className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
          </svg>
          <div className="flex-1 min-w-0">
            <p className="text-xs text-red-400 break-words">{loadError}</p>
          </div>
          <button
            onClick={() => setLoadError(null)}
            className="flex-shrink-0 text-red-500 hover:text-red-300 transition-colors"
          >
            <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
            </svg>
          </button>
        </div>
      )}

      {/* Model list or empty state */}
      {loading ? (
        <div className="flex-1 flex items-center justify-center">
          <svg className="w-5 h-5 animate-spin text-gray-500" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4l3-3-3-3v4a8 8 0 00-8 8h4z" />
          </svg>
        </div>
      ) : isEmpty ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 px-4 text-center">
          <svg
            className="w-10 h-10 text-gray-700"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"
            />
          </svg>
          <div>
            <p className="text-sm text-gray-400 font-medium">No models loaded</p>
            <p className="text-xs text-gray-600 mt-1">
              Click Load Model or drag a .pt, .pth, .onnx, or .safetensors file here
            </p>
          </div>
          <button
            onClick={handleLoadButtonClick}
            disabled={isLoading}
            className="mt-1 px-3 py-1.5 text-xs bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded transition-colors"
          >
            Load a model to get started
          </button>
        </div>
      ) : (
        <ModelList
          models={models}
          selectedModelId={selectedModelId}
          onSelect={onSelectModel}
          onRemove={onRemoveModel}
        />
      )}

      {/* Disk usage footer */}
      <DiskUsageSummary models={models} />

      {/* HuggingFace Hub search modal */}
      <HubSearchModal
        isOpen={isHubOpen}
        onClose={() => setIsHubOpen(false)}
        onDownloadComplete={handleHubDownloadComplete}
      />
    </div>
  );
}
