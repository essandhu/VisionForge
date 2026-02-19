import { useState, useEffect, useCallback } from 'react';
import { sidecarGet, sidecarFetch } from '../../lib/sidecar';
import { useHubSearch, HubModel, HubModelFile, fetchModelFiles } from '../../hooks/useHubSearch';
import { useDownloadProgress } from '../../hooks/useDownloadProgress';
import { DownloadProgress } from './DownloadProgress';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** File extensions that represent downloadable model weights or configs */
const DOWNLOADABLE_EXTENSIONS = ['.pt', '.pth', '.onnx', '.safetensors', 'config.json'];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Format a download count to a human-readable string */
function formatDownloads(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return `${n}`;
}

/** Format bytes to MB/GB */
function formatSize(bytes: number | null): string {
  if (bytes === null || bytes === 0) return 'Unknown size';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${mb.toFixed(0)} MB`;
}

/** Check if a filename is a downloadable model file */
function isDownloadable(filename: string): boolean {
  const lower = filename.toLowerCase();
  return DOWNLOADABLE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/**
 * Parse a HuggingFace model URL or model ID into a repo_id.
 *
 * Handles:
 * - "https://huggingface.co/google/vit-base-patch16-224" → "google/vit-base-patch16-224"
 * - "https://huggingface.co/google/vit-base-patch16-224/tree/main" → "google/vit-base-patch16-224"
 * - "google/vit-base-patch16-224" → "google/vit-base-patch16-224"
 *
 * Returns null if not a recognizable model reference.
 */
function parseModelReference(input: string): string | null {
  const trimmed = input.trim();

  // URL pattern
  if (trimmed.includes('huggingface.co/')) {
    try {
      const url = trimmed.startsWith('http') ? trimmed : `https://${trimmed}`;
      const u = new URL(url);
      const parts = u.pathname.split('/').filter(Boolean);
      // First two segments are owner/model
      if (parts.length >= 2) {
        return `${parts[0]}/${parts[1]}`;
      }
    } catch {
      // Not a valid URL, fall through
    }
  }

  // Direct model ID pattern: "owner/model-name" (letters, digits, _, -, .)
  if (/^[a-zA-Z0-9_-]+\/[a-zA-Z0-9._-]+$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

// ---------------------------------------------------------------------------
// Sub-component: Model result card
// ---------------------------------------------------------------------------

interface ModelCardProps {
  model: HubModel;
  isSelected: boolean;
  onSelect: (model: HubModel) => void;
}

function ModelCard({ model, isSelected, onSelect }: ModelCardProps) {
  return (
    <button
      type="button"
      className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors ${
        isSelected
          ? 'border-blue-500 bg-blue-950/40'
          : 'border-gray-700 hover:border-gray-600 bg-gray-800/50 hover:bg-gray-800'
      }`}
      onClick={() => onSelect(model)}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-gray-100 truncate">{model.id}</p>
          {model.author && (
            <p className="text-xs text-gray-400 mt-0.5">{model.author}</p>
          )}
        </div>
        <div className="flex flex-col items-end gap-1 flex-shrink-0">
          {model.pipeline_tag && (
            <span className="px-1.5 py-0.5 rounded text-xs bg-gray-700 text-gray-300 font-mono">
              {model.pipeline_tag}
            </span>
          )}
          <span className="text-xs text-gray-500">
            {formatDownloads(model.downloads)} downloads
          </span>
        </div>
      </div>
      {model.library_name && (
        <p className="text-xs text-gray-500 mt-1">{model.library_name}</p>
      )}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Sub-component: File browser
// ---------------------------------------------------------------------------

interface FileBrowserProps {
  model: HubModel;
  onDownload: (repoId: string, filename: string) => void;
  loading?: boolean;
}

function FileBrowser({ model, onDownload, loading }: FileBrowserProps) {
  const downloadableFiles = model.files.filter((f) => isDownloadable(f.name));
  const allFiles = model.files;

  const [showAll, setShowAll] = useState(false);
  const filesToShow = showAll ? allFiles : downloadableFiles;

  if (allFiles.length === 0) {
    return (
      <div className="px-4 py-6 text-center text-xs text-gray-500">
        No files found for this model.
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      <div className="flex items-center justify-between px-3 py-2 border-b border-gray-700">
        <span className="text-xs font-medium text-gray-400 flex items-center gap-1.5">
          {showAll ? `All files (${allFiles.length})` : `Model files (${downloadableFiles.length})`}
          {loading && (
            <svg className="w-3 h-3 animate-spin text-blue-400" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4l3-3-3-3v4a8 8 0 00-8 8h4z" />
            </svg>
          )}
        </span>
        {allFiles.length > downloadableFiles.length && (
          <button
            type="button"
            className="text-xs text-blue-400 hover:text-blue-300 transition-colors"
            onClick={() => setShowAll((v) => !v)}
          >
            {showAll ? 'Show model files only' : `Show all ${allFiles.length} files`}
          </button>
        )}
      </div>

      <div className="overflow-y-auto max-h-48">
        {filesToShow.length === 0 ? (
          <p className="px-3 py-4 text-xs text-gray-500 text-center">
            No downloadable model files found.
            <br />
            <button
              type="button"
              className="text-blue-400 hover:text-blue-300 mt-1"
              onClick={() => setShowAll(true)}
            >
              Show all files
            </button>
          </p>
        ) : (
          <ul className="divide-y divide-gray-700/50">
            {filesToShow.map((file: HubModelFile) => (
              <li key={file.name} className="flex items-center justify-between px-3 py-2 hover:bg-gray-800/50">
                <div className="flex-1 min-w-0 mr-2">
                  <p className="text-xs text-gray-200 font-mono truncate" title={file.name}>
                    {file.name}
                  </p>
                  <p className="text-xs text-gray-500 mt-0.5">{formatSize(file.size)}</p>
                </div>
                {isDownloadable(file.name) && (
                  <button
                    type="button"
                    className="flex-shrink-0 px-2 py-1 text-xs bg-blue-600 hover:bg-blue-500 text-white rounded transition-colors"
                    onClick={() => onDownload(model.id, file.name)}
                  >
                    Download
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sub-component: Results panel (avoids TypeScript narrowing issue with selectedModel)
// ---------------------------------------------------------------------------

interface ResultsPanelProps {
  results: HubModel[];
  selectedModel: HubModel | null;
  onSelectModel: (model: HubModel | null) => void;
  onDownload: (repoId: string, filename: string) => void;
  fileSizesLoading?: boolean;
}

function ResultsPanel({ results, selectedModel, onSelectModel, onDownload, fileSizesLoading }: ResultsPanelProps) {
  if (selectedModel) {
    return (
      <div className="flex flex-col">
        <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-700 bg-gray-800/30">
          <button
            type="button"
            className="text-xs text-blue-400 hover:text-blue-300 transition-colors flex items-center gap-1"
            onClick={() => onSelectModel(null)}
          >
            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            Back to results
          </button>
          <span className="text-xs text-gray-500">/</span>
          <span className="text-xs font-mono text-gray-300 truncate">{selectedModel.id}</span>
        </div>
        <FileBrowser model={selectedModel} onDownload={onDownload} loading={fileSizesLoading} />
      </div>
    );
  }

  return (
    <ul className="divide-y divide-gray-700/50 p-2 flex flex-col gap-1">
      {results.map((model) => (
        <li key={model.id}>
          <ModelCard
            model={model}
            isSelected={false}
            onSelect={onSelectModel}
          />
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface HubSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDownloadComplete: (filePath: string, repoId: string) => void;
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

/**
 * Modal for searching HuggingFace Hub and downloading model files.
 *
 * Supports:
 * - Text search with 300ms debounce
 * - Pasting a HF URL or model ID (owner/model) for direct access
 * - File browser showing downloadable model files
 * - SSE-based download progress
 * - Auto-close and onDownloadComplete callback after successful download
 */
export function HubSearchModal({ isOpen, onClose, onDownloadComplete }: HubSearchModalProps) {
  const { query, setQuery, results, loading, error: searchError } = useHubSearch();

  const [selectedModel, setSelectedModel] = useState<HubModel | null>(null);
  const [fileSizesLoading, setFileSizesLoading] = useState(false);
  const [directRepoId, setDirectRepoId] = useState<string | null>(null);
  const [directModelData, setDirectModelData] = useState<HubModel | null>(null);
  const [directLoading, setDirectLoading] = useState(false);
  const [directError, setDirectError] = useState<string | null>(null);

  const [jobId, setJobId] = useState<string | null>(null);
  const [activeRepoId, setActiveRepoId] = useState<string | null>(null);

  const downloadProgress = useDownloadProgress(jobId);

  // Reset state when modal opens/closes
  useEffect(() => {
    if (!isOpen) {
      setSelectedModel(null);
      setFileSizesLoading(false);
      setDirectRepoId(null);
      setDirectModelData(null);
      setDirectLoading(false);
      setDirectError(null);
      setJobId(null);
      setActiveRepoId(null);
    }
  }, [isOpen]);

  // After download completes, call onDownloadComplete and close
  useEffect(() => {
    if (downloadProgress.status === 'complete' && downloadProgress.downloadedPath && activeRepoId) {
      const path = downloadProgress.downloadedPath;
      const repo = activeRepoId;
      // Small delay to show "complete" state before closing
      const timer = setTimeout(() => {
        onDownloadComplete(path, repo);
        onClose();
      }, 800);
      return () => clearTimeout(timer);
    }
  }, [downloadProgress.status, downloadProgress.downloadedPath, activeRepoId, onDownloadComplete, onClose]);

  // Handle input changes — detect model ID / URL vs. search query
  const handleInputChange = useCallback(
    async (value: string) => {
      setDirectModelData(null);
      setDirectRepoId(null);
      setDirectError(null);
      setSelectedModel(null);

      const ref = parseModelReference(value);

      if (ref) {
        // Direct model reference — fetch model info from hub
        setDirectRepoId(ref);
        setQuery(''); // Don't trigger search
        setDirectLoading(true);
        try {
          // Search with the exact model ID to get its file list
          const encoded = encodeURIComponent(ref);
          const results = await sidecarGet<HubModel[]>(`/hub/search?query=${encoded}&limit=5`);
          // Find exact match
          const exact = results.find((m) => m.id === ref);
          const matchedModel = exact || (results.length > 0 ? results[0] : null);
          if (matchedModel) {
            setDirectModelData(matchedModel);
            // Fetch actual file sizes from dedicated endpoint
            try {
              const filesWithSizes = await fetchModelFiles(matchedModel.id);
              setDirectModelData((prev) => prev ? { ...prev, files: filesWithSizes } : prev);
            } catch {
              // Fall back to search result files (without sizes)
            }
          } else {
            setDirectError(`Model "${ref}" not found on HuggingFace Hub.`);
          }
        } catch (err) {
          setDirectError(err instanceof Error ? err.message : String(err));
        } finally {
          setDirectLoading(false);
        }
      } else {
        // Regular search query
        setDirectRepoId(null);
        setQuery(value);
      }
    },
    [setQuery],
  );

  // Select model and fetch actual file sizes from new endpoint
  const handleSelectModel = useCallback(async (model: HubModel | null) => {
    if (!model) {
      setSelectedModel(null);
      return;
    }
    setSelectedModel(model);
    setFileSizesLoading(true);
    try {
      const filesWithSizes = await fetchModelFiles(model.id);
      // Merge sizes into the selected model
      setSelectedModel((prev) => prev ? { ...prev, files: filesWithSizes } : prev);
    } catch {
      // Silently fall back to search result files (without sizes)
    } finally {
      setFileSizesLoading(false);
    }
  }, []);

  // Start a download
  const handleDownload = useCallback(async (repoId: string, filename: string) => {
    try {
      const response = await sidecarFetch('/hub/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repo_id: repoId, filename }),
      });
      const data = (await response.json()) as { job_id: string };
      setActiveRepoId(repoId);
      setJobId(data.job_id);
    } catch (err) {
      // Surface the error in UI — the download failed to start
      console.error('Failed to start download:', err);
    }
  }, []);

  if (!isOpen) return null;

  const isDownloading = jobId !== null;

  return (
    // Backdrop
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Modal card */}
      <div className="relative w-full max-w-2xl max-h-[80vh] flex flex-col bg-gray-900 border border-gray-700 rounded-xl shadow-2xl overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-700 flex-shrink-0">
          <div className="flex items-center gap-2">
            <svg className="w-4 h-4 text-orange-400" fill="currentColor" viewBox="0 0 24 24">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 14H9V8h2v8zm4 0h-2V8h2v8z" />
            </svg>
            <span className="text-sm font-semibold text-gray-100">HuggingFace Hub</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-200 transition-colors p-1 rounded hover:bg-gray-700"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Search input */}
        <div className="px-4 py-3 border-b border-gray-700 flex-shrink-0">
          <div className="relative">
            <svg
              className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
            <input
              type="text"
              autoFocus
              placeholder="Search HuggingFace Hub or paste model ID / URL..."
              className="w-full pl-10 pr-4 py-2 bg-gray-800 border border-gray-600 rounded-lg text-sm text-gray-100 placeholder-gray-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/30"
              onChange={(e) => handleInputChange(e.target.value)}
              disabled={isDownloading}
            />
          </div>
        </div>

        {/* Content area — scrollable */}
        <div className="flex-1 overflow-y-auto">

          {/* Show download progress when downloading */}
          {isDownloading ? (
            <DownloadProgress
              progress={downloadProgress.progress}
              downloadedBytes={downloadProgress.downloadedBytes}
              totalBytes={downloadProgress.totalBytes}
              status={downloadProgress.status}
              error={downloadProgress.error}
            />
          ) : (

            <>
              {/* Direct model reference — show file browser */}
              {directRepoId && (
                <div>
                  <div className="px-4 py-2 border-b border-gray-700 bg-gray-800/30">
                    <p className="text-xs text-gray-400">
                      Direct model reference:{' '}
                      <span className="text-gray-200 font-mono">{directRepoId}</span>
                    </p>
                  </div>

                  {directLoading && (
                    <div className="flex items-center justify-center py-8 gap-2">
                      <svg className="w-4 h-4 animate-spin text-blue-400" viewBox="0 0 24 24" fill="none">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4l3-3-3-3v4a8 8 0 00-8 8h4z" />
                      </svg>
                      <span className="text-xs text-gray-400">Fetching model info...</span>
                    </div>
                  )}

                  {directError && (
                    <p className="px-4 py-3 text-xs text-red-400">{directError}</p>
                  )}

                  {directModelData && !directLoading && (
                    <FileBrowser model={directModelData} onDownload={handleDownload} />
                  )}
                </div>
              )}

              {/* Search results */}
              {!directRepoId && (
                <div>
                  {/* Loading spinner */}
                  {loading && (
                    <div className="flex items-center justify-center py-8 gap-2">
                      <svg className="w-4 h-4 animate-spin text-blue-400" viewBox="0 0 24 24" fill="none">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4l3-3-3-3v4a8 8 0 00-8 8h4z" />
                      </svg>
                      <span className="text-xs text-gray-400">Searching...</span>
                    </div>
                  )}

                  {/* Search error */}
                  {searchError && !loading && (
                    <p className="px-4 py-3 text-xs text-red-400">{searchError}</p>
                  )}

                  {/* Empty state */}
                  {!loading && !searchError && results.length === 0 && query.trim() && (
                    <p className="px-4 py-8 text-xs text-gray-500 text-center">
                      No models found for "{query}"
                    </p>
                  )}

                  {/* Placeholder */}
                  {!loading && !query.trim() && !selectedModel && (
                    <div className="px-4 py-8 text-center">
                      <p className="text-xs text-gray-500">
                        Type to search for models, or paste a HuggingFace URL or model ID
                      </p>
                      <p className="text-xs text-gray-600 mt-1">
                        Example: <span className="font-mono text-gray-500">google/vit-base-patch16-224</span>
                      </p>
                    </div>
                  )}

                  {/* Results list */}
                  {!loading && results.length > 0 && (
                    <ResultsPanel
                      results={results}
                      selectedModel={selectedModel}
                      onSelectModel={handleSelectModel}
                      onDownload={handleDownload}
                      fileSizesLoading={fileSizesLoading}
                    />
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
