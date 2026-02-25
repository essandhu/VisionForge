import type { RunProgressState } from '../../hooks/useRunProgress';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface FloatingRunIndicatorProps {
  progress: RunProgressState;
  runName: string;
  onClick: () => void;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Minimal floating pill indicator for background runs.
 *
 * Positioned fixed at bottom-right (above StatusBar which is 32px/h-8).
 * Only rendered by App.tsx when activeRunId != null AND activeTab != 'benchmark'.
 *
 * On completion shows "Run Complete — View Results" to prompt navigation.
 * Clicking navigates back to the benchmark tab.
 */
export function FloatingRunIndicator({
  progress,
  runName,
  onClick,
}: FloatingRunIndicatorProps) {
  const { status, progress: pct } = progress;

  const isComplete = status === 'complete';
  const isCancelled = status === 'cancelled';
  const isError = status === 'error';

  // Choose accent color per status
  let pillClass = 'bg-gray-800 border-gray-700 hover:bg-gray-700';
  if (isComplete) pillClass = 'bg-green-950 border-green-700 hover:bg-green-900';
  else if (isCancelled) pillClass = 'bg-amber-950 border-amber-700 hover:bg-amber-900';
  else if (isError) pillClass = 'bg-red-950 border-red-800 hover:bg-red-900';

  // Truncate run name to fit pill
  const maxLen = 24;
  const shortName = runName.length > maxLen ? `${runName.slice(0, maxLen)}…` : runName;

  let statusLabel: string;
  if (isComplete) statusLabel = 'Run Complete — View Results';
  else if (isCancelled) statusLabel = 'Cancelled';
  else if (isError) statusLabel = 'Error';
  else statusLabel = `${Math.round(pct)}%`;

  return (
    <button
      onClick={onClick}
      title={isComplete ? 'View Results' : `${runName} — ${statusLabel}`}
      className={`
        fixed bottom-10 right-4 z-40
        flex items-center gap-2.5 px-3 py-2
        rounded-full border shadow-lg
        text-xs font-medium text-gray-100
        transition-colors cursor-pointer
        ${pillClass}
      `}
    >
      {/* Pulsing dot for running state */}
      {!isComplete && !isCancelled && !isError && (
        <span className="relative flex h-2 w-2 shrink-0">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500" />
        </span>
      )}
      {isComplete && (
        <span className="h-2 w-2 shrink-0 rounded-full bg-green-400" />
      )}
      {isCancelled && (
        <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" />
      )}
      {isError && (
        <span className="h-2 w-2 shrink-0 rounded-full bg-red-400" />
      )}

      {/* Run name + status */}
      <div className="flex flex-col items-start leading-tight max-w-[180px]">
        <span className="truncate w-full text-gray-300">{shortName}</span>
        <span className={`text-xs ${isComplete ? 'text-green-400 font-semibold' : 'text-gray-500'}`}>
          {statusLabel}
        </span>
      </div>

      {/* Mini progress bar (only during running) */}
      {!isComplete && !isCancelled && !isError && (
        <div className="w-16 bg-gray-700 rounded-full h-1 shrink-0 overflow-hidden">
          <div
            className="h-full bg-blue-500 rounded-full transition-all duration-500"
            style={{ width: `${Math.min(100, pct)}%` }}
          />
        </div>
      )}
    </button>
  );
}
