import type { RunProgressState } from '../../hooks/useRunProgress';
import type { Run } from '../../lib/runs';
import { formatDuration } from '../../lib/runs';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface RunProgressDashboardProps {
  progress: RunProgressState;
  run: Run;
  onCancel: () => void;
  onViewResults: () => void;
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

/** Animated progress bar — blue fill, smooth CSS transition */
function ProgressBar({ value }: { value: number }) {
  const pct = Math.min(100, Math.max(0, value));
  return (
    <div className="w-full bg-gray-800 rounded-full h-2 overflow-hidden">
      <div
        className="h-full bg-blue-500 rounded-full transition-all duration-500 ease-out"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

/** Circular CPU utilization indicator */
function CpuCircle({ percent }: { percent: number }) {
  const size = 56;
  const strokeWidth = 5;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const filled = circumference * (1 - percent / 100);

  return (
    <svg width={size} height={size} className="-rotate-90">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="#374151"
        strokeWidth={strokeWidth}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="#3b82f6"
        strokeWidth={strokeWidth}
        strokeDasharray={circumference}
        strokeDashoffset={filled}
        strokeLinecap="round"
        className="transition-all duration-500"
      />
    </svg>
  );
}

/** Stat card with a large value and label */
function StatCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <div className="bg-gray-900 rounded-lg p-4 flex flex-col gap-1">
      <span className="text-xs text-gray-500 uppercase tracking-wide">{label}</span>
      <span className={`text-2xl font-bold ${accent ? 'text-blue-400' : 'text-white'}`}>
        {value}
      </span>
      {sub && <span className="text-xs text-gray-500">{sub}</span>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------

export function RunProgressDashboard({
  progress,
  run,
  onCancel,
  onViewResults,
}: RunProgressDashboardProps) {
  const {
    status,
    batchesDone,
    totalBatches,
    etaSeconds,
    samplesPerSec,
    gpuMemoryMb,
    cpuPercent,
    ramMb,
    liveMetrics,
    durationSecs,
  } = progress;

  const progressPct = progress.progress;
  const isRunning = status === 'running';
  const isComplete = status === 'complete';
  const isCancelled = status === 'cancelled';
  const isError = status === 'error';

  // Accuracy display
  const accuracyStr = liveMetrics?.accuracy != null
    ? `${(liveMetrics.accuracy * 100).toFixed(1)}%`
    : 'Calculating...';

  // ETA display
  const etaStr = etaSeconds != null
    ? `ETA ${formatDuration(etaSeconds)}`
    : isRunning ? 'Estimating...' : '--';

  // Samples/sec
  const spStr = samplesPerSec != null
    ? `${samplesPerSec.toFixed(1)} samples/s`
    : '--';

  // GPU memory
  const gpuStr = gpuMemoryMb
    ? `${gpuMemoryMb.allocated_mb} MB / ${gpuMemoryMb.peak_mb} MB peak`
    : 'N/A';

  // GPU bar width
  const gpuBarPct = gpuMemoryMb && gpuMemoryMb.peak_mb > 0
    ? Math.min(100, (gpuMemoryMb.allocated_mb / gpuMemoryMb.peak_mb) * 100)
    : 0;

  // RAM
  const ramStr = ramMb != null ? `${(ramMb / 1024).toFixed(1)} GB RAM` : '--';

  return (
    <div className="h-full overflow-y-auto bg-gray-950 p-6">
      <div className="max-w-2xl mx-auto space-y-4">

        {/* Header row: run name + cancel/view button */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-white truncate">{run.display_name}</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              {run.task_type === 'detection' ? 'Object Detection' : 'Classification'} · {run.device.toUpperCase()} · batch {run.batch_size}
            </p>
          </div>
          <div className="flex gap-2 shrink-0">
            {isComplete && (
              <button
                onClick={onViewResults}
                className="px-3 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white rounded transition-colors"
              >
                View Results
              </button>
            )}
            {isRunning && (
              <button
                onClick={onCancel}
                className="px-3 py-1.5 text-xs font-semibold bg-red-700 hover:bg-red-600 text-white rounded transition-colors"
              >
                Cancel
              </button>
            )}
          </div>
        </div>

        {/* Status banners */}
        {isComplete && (
          <div className="px-4 py-3 bg-green-950 border border-green-800 rounded-lg flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-green-300">Run complete</p>
              {durationSecs != null && (
                <p className="text-xs text-green-500 mt-0.5">Finished in {formatDuration(durationSecs)}</p>
              )}
            </div>
            <button
              onClick={onViewResults}
              className="px-3 py-1.5 text-xs font-semibold bg-green-700 hover:bg-green-600 text-white rounded transition-colors"
            >
              View Results
            </button>
          </div>
        )}

        {isCancelled && (
          <div className="px-4 py-3 bg-amber-950 border border-amber-800 rounded-lg">
            <p className="text-sm font-semibold text-amber-300">
              Run cancelled — Partial: {Math.round(progressPct)}% of samples evaluated
            </p>
            <p className="text-xs text-amber-500 mt-0.5">
              Partial results have been saved and can be viewed below.
            </p>
          </div>
        )}

        {isError && (
          <div className="px-4 py-3 bg-red-950 border border-red-800 rounded-lg">
            <p className="text-sm font-semibold text-red-300">Inference failed</p>
            {progress.error && (
              <p className="text-xs text-red-400 mt-0.5 font-mono">{progress.error}</p>
            )}
          </div>
        )}

        {/* TIER 1 — Core progress stats */}
        <div className="bg-gray-900 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span className="font-medium">
              Batch {batchesDone} / {totalBatches > 0 ? totalBatches : '?'}
            </span>
            <span className="font-mono">{Math.round(progressPct)}%</span>
          </div>
          <ProgressBar value={progressPct} />
          <div className="flex gap-4 text-xs text-gray-500">
            <span>{etaStr}</span>
            <span>·</span>
            <span>{spStr}</span>
          </div>
        </div>

        {/* TIER 2 — Live metrics preview */}
        <div className="grid grid-cols-2 gap-3">
          <StatCard
            label="Live Accuracy"
            value={accuracyStr}
            sub={liveMetrics?.accuracy != null ? 'Updates per batch' : undefined}
            accent
          />
          <StatCard
            label="Elapsed"
            value={durationSecs != null
              ? formatDuration(durationSecs)
              : isRunning ? 'Running...' : '--'}
            sub={isRunning ? 'In progress' : undefined}
          />
        </div>

        {/* TIER 3 — Hardware utilization */}
        <div className="bg-gray-900 rounded-lg p-4">
          <p className="text-xs text-gray-500 uppercase tracking-wide mb-3">Hardware</p>
          <div className="grid grid-cols-3 gap-4">

            {/* GPU memory — mini bar chart */}
            <div className="flex flex-col gap-2">
              <span className="text-xs text-gray-400 font-medium">GPU Memory</span>
              <div className="space-y-1">
                <div className="flex justify-between text-xs text-gray-500">
                  <span>Allocated</span>
                  <span className="font-mono">
                    {gpuMemoryMb ? `${gpuMemoryMb.allocated_mb} MB` : 'N/A'}
                  </span>
                </div>
                <div className="w-full bg-gray-800 rounded-full h-1.5 overflow-hidden">
                  <div
                    className="h-full bg-violet-500 rounded-full transition-all duration-500"
                    style={{ width: `${gpuBarPct}%` }}
                  />
                </div>
                <div className="text-xs text-gray-600">{gpuStr}</div>
              </div>
            </div>

            {/* CPU — circular indicator */}
            <div className="flex flex-col items-center gap-1">
              <span className="text-xs text-gray-400 font-medium">CPU</span>
              <div className="relative">
                <CpuCircle percent={cpuPercent ?? 0} />
                <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-white">
                  {cpuPercent != null ? `${Math.round(cpuPercent)}%` : '--'}
                </span>
              </div>
            </div>

            {/* RAM */}
            <div className="flex flex-col gap-1">
              <span className="text-xs text-gray-400 font-medium">RAM</span>
              <span className="text-lg font-bold text-white">
                {ramMb != null ? `${(ramMb / 1024).toFixed(1)}` : '--'}
              </span>
              <span className="text-xs text-gray-500">{ramMb != null ? 'GB used' : ramStr}</span>
            </div>

          </div>
        </div>

      </div>
    </div>
  );
}
