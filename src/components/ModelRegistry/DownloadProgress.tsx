import { DownloadStatus } from '../../hooks/useDownloadProgress';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface DownloadProgressProps {
  progress: number;
  downloadedBytes: number;
  totalBytes: number;
  status: DownloadStatus;
  error: string | null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatMB(bytes: number): string {
  if (bytes === 0) return '0';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1000) return `${(mb / 1024).toFixed(1)} GB`;
  return `${mb.toFixed(1)} MB`;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Inline progress bar shown during a HuggingFace Hub model download.
 *
 * Replaces the file browser in HubSearchModal while a download is in progress.
 * Shows percentage, bytes downloaded / total, and handles error and complete states.
 */
export function DownloadProgress({
  progress,
  downloadedBytes,
  totalBytes,
  status,
  error,
}: DownloadProgressProps) {
  if (status === 'error') {
    return (
      <div className="px-4 py-6 text-center">
        <svg
          className="w-8 h-8 text-red-400 mx-auto mb-2"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
        <p className="text-sm text-red-400 font-medium">Download failed</p>
        {error && <p className="text-xs text-red-500 mt-1 break-words">{error}</p>}
      </div>
    );
  }

  if (status === 'complete') {
    return (
      <div className="px-4 py-6 text-center">
        <svg
          className="w-8 h-8 text-green-400 mx-auto mb-2"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
        <p className="text-sm text-green-400 font-medium">Download complete</p>
        <p className="text-xs text-gray-500 mt-1">Registering model...</p>
      </div>
    );
  }

  // Downloading state
  const clampedProgress = Math.min(100, Math.max(0, progress));

  return (
    <div className="px-4 py-6">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs text-gray-400 font-medium">Downloading model file</span>
        <span className="text-xs text-blue-400 font-mono">{clampedProgress.toFixed(1)}%</span>
      </div>

      {/* Progress bar track */}
      <div className="w-full h-2 bg-gray-700 rounded-full overflow-hidden">
        <div
          className="h-full bg-blue-500 rounded-full transition-all duration-300 ease-out"
          style={{ width: `${clampedProgress}%` }}
        />
      </div>

      {/* Byte counts */}
      <div className="flex items-center justify-between mt-2">
        <span className="text-xs text-gray-500">
          {totalBytes > 0
            ? `${formatMB(downloadedBytes)} / ${formatMB(totalBytes)}`
            : 'Starting download...'}
        </span>
        <span className="text-xs text-gray-600">
          {status === 'downloading' && clampedProgress === 0 ? 'Connecting...' : ''}
        </span>
      </div>
    </div>
  );
}
