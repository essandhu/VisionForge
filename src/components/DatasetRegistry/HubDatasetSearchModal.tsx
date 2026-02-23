import { useState, useEffect, useCallback } from 'react';
import { SIDECAR_URL, sidecarFetch } from '../../lib/sidecar';
import { useHubDatasetSearch, HubDataset, DatasetInfo } from '../../hooks/useHubDatasetSearch';
import { useDownloadProgress } from '../../hooks/useDownloadProgress';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DATASET_STREAM_OPTIONS = {
  streamUrlBuilder: (jobId: string) =>
    `${SIDECAR_URL}/hub/datasets/download/${jobId}/stream`,
  completePathKey: 'root_path',
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Format a download count to a human-readable string */
function formatDownloads(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return `${n}`;
}

/** Format sample count to a human-readable string */
function formatSamples(n: number | null): string {
  if (n === null || n === undefined) return 'unknown samples';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M samples`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K samples`;
  return `${n} samples`;
}

/**
 * Parse a HuggingFace dataset URL or dataset ID into a repo_id.
 *
 * Handles:
 * - "https://huggingface.co/datasets/microsoft/coco" → "microsoft/coco"
 * - "https://huggingface.co/datasets/cppe-5" → "cppe-5"
 * - "microsoft/coco" → "microsoft/coco"
 * - "cppe-5" (simple name) → handled as a search query (not a direct ID)
 *
 * Returns null if not a recognizable direct dataset reference.
 */
function parseDatasetReference(input: string): string | null {
  const trimmed = input.trim();

  // URL pattern — must include "datasets/" segment
  if (trimmed.includes('huggingface.co/datasets/')) {
    try {
      const url = trimmed.startsWith('http') ? trimmed : `https://${trimmed}`;
      const u = new URL(url);
      const parts = u.pathname.split('/').filter(Boolean);
      // Path is: /datasets/org/name OR /datasets/name
      const datasetsIdx = parts.indexOf('datasets');
      if (datasetsIdx !== -1 && datasetsIdx + 1 < parts.length) {
        const remaining = parts.slice(datasetsIdx + 1);
        if (remaining.length >= 2) {
          return `${remaining[0]}/${remaining[1]}`;
        }
        if (remaining.length === 1) {
          return remaining[0];
        }
      }
    } catch {
      // Not a valid URL, fall through
    }
  }

  // Direct dataset ID pattern: "owner/dataset-name" (letters, digits, _, -, .)
  if (/^[a-zA-Z0-9_-]+\/[a-zA-Z0-9._-]+$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

/** Format badge color based on detected format */
function formatBadgeClass(format: string): string {
  switch (format) {
    case 'coco':
      return 'bg-amber-900/50 text-amber-300 border border-amber-700/50';
    case 'imagenet':
      return 'bg-teal-900/50 text-teal-300 border border-teal-700/50';
    default:
      return 'bg-purple-900/50 text-purple-300 border border-purple-700/50';
  }
}

// ---------------------------------------------------------------------------
// Sub-component: Spinner
// ---------------------------------------------------------------------------

function Spinner() {
  return (
    <svg className="w-4 h-4 animate-spin text-blue-400" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8v4l3-3-3-3v4a8 8 0 00-8 8h4z"
      />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Sub-component: Dataset card (search results)
// ---------------------------------------------------------------------------

interface DatasetCardProps {
  dataset: HubDataset;
  onSelect: (dataset: HubDataset) => void;
}

function DatasetCard({ dataset, onSelect }: DatasetCardProps) {
  const visibleTags = dataset.task_categories
    .map((t) => t.replace('task_categories:', ''))
    .slice(0, 3);

  return (
    <button
      type="button"
      className="w-full text-left px-3 py-2.5 rounded-lg border border-gray-700 hover:border-gray-600 bg-gray-800/50 hover:bg-gray-800 transition-colors"
      onClick={() => onSelect(dataset)}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-gray-100 truncate">{dataset.id}</p>
          {dataset.author && (
            <p className="text-xs text-gray-400 mt-0.5">{dataset.author}</p>
          )}
        </div>
        <div className="flex flex-col items-end gap-1 flex-shrink-0">
          <span className="text-xs text-gray-500">
            {formatDownloads(dataset.downloads)} downloads
          </span>
        </div>
      </div>
      {visibleTags.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-1.5">
          {visibleTags.map((tag) => (
            <span
              key={tag}
              className="px-1.5 py-0.5 rounded text-xs bg-gray-700 text-gray-300 font-mono"
            >
              {tag}
            </span>
          ))}
        </div>
      )}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Sub-component: Dataset info panel (after selecting a dataset)
// ---------------------------------------------------------------------------

interface DatasetInfoPanelProps {
  info: DatasetInfo;
  selectedSplit: string;
  onSplitSelect: (split: string) => void;
  onBack: () => void;
  onDownload: () => void;
  isDownloading: boolean;
  downloadError: string | null;
}

function DatasetInfoPanel({
  info,
  selectedSplit,
  onSplitSelect,
  onBack,
  onDownload,
  isDownloading,
  downloadError,
}: DatasetInfoPanelProps) {
  return (
    <div className="flex flex-col">
      {/* Back link + repo ID */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-700 bg-gray-800/30">
        <button
          type="button"
          className="text-xs text-blue-400 hover:text-blue-300 transition-colors flex items-center gap-1"
          onClick={onBack}
        >
          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          Back to results
        </button>
        <span className="text-xs text-gray-500">/</span>
        <span className="text-xs font-mono text-gray-300 truncate">{info.repo_id}</span>
      </div>

      <div className="px-4 py-3 space-y-3">
        {/* Detected format badge */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-400">Detected format:</span>
          <span className={`px-2 py-0.5 rounded text-xs font-semibold ${formatBadgeClass(info.detected_format)}`}>
            {info.detected_format === 'coco' ? 'COCO format' :
             info.detected_format === 'imagenet' ? 'ImageNet format' :
             'HuggingFace (generic)'}
          </span>
        </div>

        {/* Description */}
        {info.description && (
          <p className="text-xs text-gray-400 leading-relaxed line-clamp-3">
            {info.description}
          </p>
        )}

        {/* Split selector */}
        <div>
          <p className="text-xs font-medium text-gray-300 mb-2">
            Available splits ({info.splits.length}):
          </p>
          <div className="flex flex-col gap-1.5">
            {info.splits.map((split) => (
              <label
                key={split.name}
                className="flex items-center gap-2.5 px-2.5 py-1.5 rounded cursor-pointer hover:bg-gray-800/60 transition-colors"
              >
                <input
                  type="radio"
                  name="split-selector"
                  value={split.name}
                  checked={selectedSplit === split.name}
                  onChange={() => onSplitSelect(split.name)}
                  className="accent-blue-500"
                />
                <span className="text-sm text-gray-200 font-mono">{split.name}</span>
                {split.num_examples !== null && split.num_examples !== undefined && (
                  <span className="text-xs text-gray-500 ml-auto">
                    {formatSamples(split.num_examples)}
                  </span>
                )}
              </label>
            ))}
          </div>
        </div>

        {/* Download error */}
        {downloadError && (
          <p className="text-xs text-red-400">{downloadError}</p>
        )}

        {/* Download button */}
        <button
          type="button"
          onClick={onDownload}
          disabled={isDownloading || !selectedSplit}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-sm bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg transition-colors font-medium"
        >
          {isDownloading ? (
            <>
              <Spinner />
              Downloading...
            </>
          ) : (
            <>
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              Download "{selectedSplit}" split
            </>
          )}
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sub-component: Download progress display
// ---------------------------------------------------------------------------

interface DatasetDownloadProgressProps {
  progress: number;
  status: string;
  error: string | null;
  detectedFormat: string | null;
  message?: string;
}

function DatasetDownloadProgress({ progress, status, error, detectedFormat }: DatasetDownloadProgressProps) {
  if (status === 'error') {
    return (
      <div className="px-4 py-6 text-center">
        <svg className="w-8 h-8 text-red-400 mx-auto mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <p className="text-sm text-red-400 font-medium">Download failed</p>
        {error && <p className="text-xs text-red-500 mt-1 break-words">{error}</p>}
      </div>
    );
  }

  if (status === 'complete') {
    return (
      <div className="px-4 py-6 text-center">
        <svg className="w-8 h-8 text-green-400 mx-auto mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <p className="text-sm text-green-400 font-medium">Download complete</p>
        {detectedFormat && (
          <p className="text-xs text-gray-500 mt-1">
            Format: <span className="font-mono">{detectedFormat}</span>
          </p>
        )}
        <p className="text-xs text-gray-500 mt-1">Registering dataset...</p>
      </div>
    );
  }

  const clampedProgress = Math.min(100, Math.max(0, progress));
  const isProcessing = status === 'processing';

  return (
    <div className="px-4 py-6">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs text-gray-400 font-medium">
          {isProcessing ? 'Processing dataset' : 'Downloading dataset'}
        </span>
        <span className="text-xs text-blue-400 font-mono">{clampedProgress.toFixed(1)}%</span>
      </div>

      {/* Progress bar track */}
      <div className="w-full h-2 bg-gray-700 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ease-out ${
            isProcessing ? 'bg-purple-500' : 'bg-blue-500'
          }`}
          style={{ width: `${clampedProgress}%` }}
        />
      </div>

      <div className="mt-2">
        <span className="text-xs text-gray-500">
          {isProcessing
            ? 'Processing downloaded data...'
            : clampedProgress === 0
            ? 'Connecting...'
            : 'Downloading from HuggingFace Hub...'}
        </span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface HubDatasetSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Called when a dataset finishes downloading — rootPath is the local cache directory. */
  onDownloadComplete: (rootPath: string, repoId: string) => void;
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

/**
 * Modal for searching HuggingFace Datasets Hub and downloading datasets.
 *
 * Supports:
 * - Text search with 300ms debounce
 * - Pasting a HF dataset URL (huggingface.co/datasets/...) or owner/name ID
 * - Dataset info panel with split selector and detected format badge
 * - SSE-based download progress
 * - Auto-close and onDownloadComplete callback after successful download
 */
export function HubDatasetSearchModal({
  isOpen,
  onClose,
  onDownloadComplete,
}: HubDatasetSearchModalProps) {
  const { query, setQuery, results, loading, error: searchError, fetchDatasetInfo } =
    useHubDatasetSearch();

  // Selected dataset from search results
  const [selectedDataset, setSelectedDataset] = useState<HubDataset | null>(null);
  // Full dataset info (fetched after selecting)
  const [datasetInfo, setDatasetInfo] = useState<DatasetInfo | null>(null);
  const [infoLoading, setInfoLoading] = useState(false);
  const [infoError, setInfoError] = useState<string | null>(null);

  // Direct dataset reference (from pasted URL or owner/name)
  const [directRepoId, setDirectRepoId] = useState<string | null>(null);
  const [directLoading, setDirectLoading] = useState(false);
  const [directError, setDirectError] = useState<string | null>(null);

  // Split selection
  const [selectedSplit, setSelectedSplit] = useState<string>('');

  // Download state
  const [jobId, setJobId] = useState<string | null>(null);
  const [activeRepoId, setActiveRepoId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const downloadProgress = useDownloadProgress(jobId, DATASET_STREAM_OPTIONS);

  // Reset state when modal closes
  useEffect(() => {
    if (!isOpen) {
      setSelectedDataset(null);
      setDatasetInfo(null);
      setInfoLoading(false);
      setInfoError(null);
      setDirectRepoId(null);
      setDirectLoading(false);
      setDirectError(null);
      setSelectedSplit('');
      setJobId(null);
      setActiveRepoId(null);
      setDownloadError(null);
    }
  }, [isOpen]);

  // After download completes, call onDownloadComplete and close
  useEffect(() => {
    if (
      downloadProgress.status === 'complete' &&
      downloadProgress.downloadedPath &&
      activeRepoId
    ) {
      const rootPath = downloadProgress.downloadedPath;
      const repo = activeRepoId;
      const timer = setTimeout(() => {
        Promise.resolve(onDownloadComplete(rootPath, repo)).then(() => onClose());
      }, 800);
      return () => clearTimeout(timer);
    }
  }, [
    downloadProgress.status,
    downloadProgress.downloadedPath,
    activeRepoId,
    onDownloadComplete,
    onClose,
  ]);

  // Default split selection when dataset info loads
  useEffect(() => {
    if (datasetInfo && datasetInfo.splits.length > 0) {
      const trainSplit = datasetInfo.splits.find((s) => s.name === 'train');
      setSelectedSplit(trainSplit ? 'train' : datasetInfo.splits[0].name);
    }
  }, [datasetInfo]);

  // Handle input change — detect dataset reference vs. search query
  const handleInputChange = useCallback(
    async (value: string) => {
      setSelectedDataset(null);
      setDatasetInfo(null);
      setInfoError(null);
      setDirectError(null);
      setDownloadError(null);

      const ref = parseDatasetReference(value);

      if (ref) {
        // Direct dataset reference — fetch info immediately
        setDirectRepoId(ref);
        setQuery(''); // Don't trigger debounced search
        setDirectLoading(true);
        try {
          const info = await fetchDatasetInfo(ref);
          setDatasetInfo(info);
          setDirectRepoId(ref);
        } catch (err) {
          setDirectError(
            err instanceof Error ? err.message : `Dataset "${ref}" not found on HuggingFace Hub.`,
          );
        } finally {
          setDirectLoading(false);
        }
      } else {
        // Regular search query
        setDirectRepoId(null);
        setQuery(value);
      }
    },
    [setQuery, fetchDatasetInfo],
  );

  // Select a dataset from search results and fetch its info
  const handleSelectDataset = useCallback(
    async (dataset: HubDataset) => {
      setSelectedDataset(dataset);
      setDatasetInfo(null);
      setInfoLoading(true);
      setInfoError(null);
      try {
        const info = await fetchDatasetInfo(dataset.id);
        setDatasetInfo(info);
      } catch (err) {
        setInfoError(err instanceof Error ? err.message : String(err));
      } finally {
        setInfoLoading(false);
      }
    },
    [fetchDatasetInfo],
  );

  // Go back to search results
  const handleBack = useCallback(() => {
    setSelectedDataset(null);
    setDatasetInfo(null);
    setInfoError(null);
    setDirectRepoId(null);
    setDirectError(null);
  }, []);

  // Start download
  const handleDownload = useCallback(async () => {
    const repoId = directRepoId ?? selectedDataset?.id;
    if (!repoId || !selectedSplit) return;

    setDownloadError(null);
    try {
      const response = await sidecarFetch('/hub/datasets/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repo_id: repoId,
          split: selectedSplit,
          config: datasetInfo?.configs?.[0] ?? null,
        }),
      });
      const data = (await response.json()) as { job_id: string };
      setActiveRepoId(repoId);
      setJobId(data.job_id);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Failed to start download');
    }
  }, [directRepoId, selectedDataset, selectedSplit, datasetInfo]);

  if (!isOpen) return null;

  const isDownloading = jobId !== null;

  // Determine what to show in the content area
  const showDownloadProgress = isDownloading;
  const showDirectInfo = !isDownloading && directRepoId && datasetInfo;
  const showDirectLoading = !isDownloading && directRepoId && directLoading;
  const showDirectError = !isDownloading && directRepoId && directError;
  const showSelectedInfo = !isDownloading && !directRepoId && selectedDataset && datasetInfo;
  const showInfoLoading = !isDownloading && !directRepoId && selectedDataset && infoLoading;
  const showInfoError = !isDownloading && !directRepoId && selectedDataset && infoError;
  const showSearchResults = !isDownloading && !directRepoId && !selectedDataset;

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
            {/* HuggingFace dataset icon */}
            <svg className="w-4 h-4 text-orange-400" fill="currentColor" viewBox="0 0 24 24">
              <path d="M4 7v10c0 2 1 3 3 3h10c2 0 3-1 3-3V7M4 7c0-2 1-3 3-3h10c2 0 3 1 3 3M4 7h16M9 3v4M15 3v4" />
            </svg>
            <span className="text-sm font-semibold text-gray-100">HuggingFace Datasets Hub</span>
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
              placeholder="Search datasets or paste a HuggingFace dataset URL / owner/name..."
              className="w-full pl-10 pr-4 py-2 bg-gray-800 border border-gray-600 rounded-lg text-sm text-gray-100 placeholder-gray-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/30"
              onChange={(e) => handleInputChange(e.target.value)}
              disabled={isDownloading}
            />
          </div>
        </div>

        {/* Content area — scrollable */}
        <div className="flex-1 overflow-y-auto">

          {/* Download progress */}
          {showDownloadProgress && (
            <DatasetDownloadProgress
              progress={downloadProgress.progress}
              status={downloadProgress.status}
              error={downloadProgress.error}
              detectedFormat={downloadProgress.detectedFormat}
            />
          )}

          {/* Direct reference loading */}
          {showDirectLoading && (
            <div className="flex items-center justify-center py-8 gap-2">
              <Spinner />
              <span className="text-xs text-gray-400">Fetching dataset info...</span>
            </div>
          )}

          {/* Direct reference error */}
          {showDirectError && (
            <p className="px-4 py-3 text-xs text-red-400">{directError}</p>
          )}

          {/* Direct dataset info panel */}
          {showDirectInfo && (
            <DatasetInfoPanel
              info={datasetInfo!}
              selectedSplit={selectedSplit}
              onSplitSelect={setSelectedSplit}
              onBack={handleBack}
              onDownload={handleDownload}
              isDownloading={isDownloading}
              downloadError={downloadError}
            />
          )}

          {/* Selected dataset info loading */}
          {showInfoLoading && (
            <div className="flex items-center justify-center py-8 gap-2">
              <Spinner />
              <span className="text-xs text-gray-400">Loading dataset info...</span>
            </div>
          )}

          {/* Selected dataset info error */}
          {showInfoError && (
            <div className="flex flex-col">
              <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-700 bg-gray-800/30">
                <button
                  type="button"
                  className="text-xs text-blue-400 hover:text-blue-300 transition-colors flex items-center gap-1"
                  onClick={handleBack}
                >
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                  Back to results
                </button>
              </div>
              <p className="px-4 py-3 text-xs text-red-400">{infoError}</p>
            </div>
          )}

          {/* Selected dataset info panel */}
          {showSelectedInfo && (
            <DatasetInfoPanel
              info={datasetInfo!}
              selectedSplit={selectedSplit}
              onSplitSelect={setSelectedSplit}
              onBack={handleBack}
              onDownload={handleDownload}
              isDownloading={isDownloading}
              downloadError={downloadError}
            />
          )}

          {/* Search results area */}
          {showSearchResults && (
            <div>
              {/* Loading spinner */}
              {loading && (
                <div className="flex items-center justify-center py-8 gap-2">
                  <Spinner />
                  <span className="text-xs text-gray-400">Searching...</span>
                </div>
              )}

              {/* Search error */}
              {searchError && !loading && (
                <p className="px-4 py-3 text-xs text-red-400">{searchError}</p>
              )}

              {/* Empty state — no query */}
              {!loading && !searchError && !query.trim() && (
                <div className="px-4 py-8 text-center">
                  <p className="text-xs text-gray-500">
                    Type to search for datasets, or paste a HuggingFace dataset URL or ID
                  </p>
                  <p className="text-xs text-gray-600 mt-1">
                    Example:{' '}
                    <span className="font-mono text-gray-500">microsoft/coco-2014</span>
                    {' '}or{' '}
                    <span className="font-mono text-gray-500">cppe-5</span>
                  </p>
                </div>
              )}

              {/* Empty results */}
              {!loading && !searchError && results.length === 0 && query.trim() && (
                <p className="px-4 py-8 text-xs text-gray-500 text-center">
                  No datasets found for "{query}"
                </p>
              )}

              {/* Results list */}
              {!loading && results.length > 0 && (
                <ul className="divide-y divide-gray-700/50 p-2 flex flex-col gap-1">
                  {results.map((dataset) => (
                    <li key={dataset.id}>
                      <DatasetCard dataset={dataset} onSelect={handleSelectDataset} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
