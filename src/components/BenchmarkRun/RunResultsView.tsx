import { useState } from "react";
import type { Run, RunMetrics } from "../../lib/runs";
import { formatDuration } from "../../lib/runs";
import { PerClassTable } from "./PerClassTable";
import { PerClassBarChart } from "./PerClassBarChart";
import { ConfusionMatrix } from "./ConfusionMatrix";
import { CellDrilldownPanel } from "./CellDrilldownPanel";

interface RunResultsViewProps {
  run: Run;
  modelName: string;
  datasetName: string;
  onNewRun?: () => void;
}

// ---------------------------------------------------------------------------
// Status badge
// ---------------------------------------------------------------------------

function StatusBadge({ status }: { status: Run['status'] }) {
  const config: Record<Run['status'], { label: string; classes: string }> = {
    complete: { label: 'Complete', classes: 'bg-green-900/60 text-green-300 border-green-700' },
    cancelled: { label: 'Cancelled', classes: 'bg-amber-900/60 text-amber-300 border-amber-700' },
    error: { label: 'Error', classes: 'bg-red-900/60 text-red-300 border-red-700' },
    running: { label: 'Running', classes: 'bg-blue-900/60 text-blue-300 border-blue-700' },
  };
  const { label, classes } = config[status];
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${classes}`}>
      {label}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Task type badge
// ---------------------------------------------------------------------------

function TaskTypeBadge({ taskType }: { taskType: Run['task_type'] }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${
      taskType === 'detection'
        ? 'bg-purple-900/60 text-purple-300 border-purple-700'
        : 'bg-teal-900/60 text-teal-300 border-teal-700'
    }`}>
      {taskType === 'detection' ? 'Detection' : 'Classification'}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Metric stat card
// ---------------------------------------------------------------------------

interface StatCardProps {
  label: string;
  value: number | undefined;
}

function StatCard({ label, value }: StatCardProps) {
  const displayValue = value !== undefined
    ? `${(value * 100).toFixed(1)}%`
    : '—';

  return (
    <div className="flex flex-col items-center justify-center bg-gray-900 border border-gray-800 rounded-xl px-4 py-5 flex-1 min-w-0">
      <span className="text-2xl font-bold text-white tabular-nums">{displayValue}</span>
      <span className="text-xs text-gray-500 mt-1.5 text-center">{label}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Top-level metric cards by task type
// ---------------------------------------------------------------------------

function MetricsSection({ metrics, taskType }: { metrics: RunMetrics; taskType: Run['task_type'] }) {
  const hasAnyMetric = Object.values(metrics).some((v) => v !== undefined);

  if (!hasAnyMetric) {
    return (
      <div className="flex items-center justify-center h-24 text-sm text-gray-600 bg-gray-900 border border-gray-800 rounded-xl">
        No metrics available
      </div>
    );
  }

  if (taskType === 'detection') {
    return (
      <div className="flex gap-3">
        <StatCard label="mAP" value={metrics.map} />
        <StatCard label="mAP@50" value={metrics.map_50} />
        <StatCard label="mAP@75" value={metrics.map_75} />
        <StatCard label="Mean IoU" value={metrics.mean_iou} />
      </div>
    );
  }

  // Classification
  return (
    <div className="flex gap-3">
      <StatCard label="Accuracy" value={metrics.accuracy} />
      <StatCard label="Precision" value={metrics.precision} />
      <StatCard label="Recall" value={metrics.recall} />
      <StatCard label="F1" value={metrics.f1} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function RunResultsView({ run, modelName, datasetName, onNewRun }: RunResultsViewProps) {
  const [selectedCell, setSelectedCell] = useState<{
    trueClass: number;
    predClass: number;
  } | null>(null);

  const startedAt = new Date(run.started_at).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const isPartial = run.status === 'cancelled';
  const partialPct = Math.round(run.progress * 100);

  // Class names for confusion matrix — derived from per_class data
  const classNames = run.per_class.map((pc) => pc.class_name);

  return (
    <div className="flex flex-col h-full overflow-y-auto bg-gray-950">
      <div className="flex flex-col gap-6 p-6 max-w-6xl w-full mx-auto">

        {/* ----------------------------------------------------------------
            Section 1 — Run Metadata Header
        ---------------------------------------------------------------- */}
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            {/* Left: names + badges */}
            <div className="flex flex-col gap-2 min-w-0">
              <h2 className="text-base font-semibold text-white truncate">{run.display_name}</h2>
              <div className="flex flex-wrap items-center gap-2 text-xs text-gray-400">
                <span className="font-medium text-gray-300">{modelName}</span>
                <span className="text-gray-700">·</span>
                <span className="font-medium text-gray-300">{datasetName}</span>
                <span className="text-gray-700">·</span>
                <TaskTypeBadge taskType={run.task_type} />
              </div>
            </div>
            {/* Right: status + timing */}
            <div className="flex flex-col items-end gap-2 shrink-0 text-xs text-gray-500">
              {onNewRun && (
                <button
                  onClick={onNewRun}
                  className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-gray-800 hover:bg-gray-700 text-gray-300 hover:text-white border border-gray-700 rounded transition-colors"
                >
                  <span className="text-sm leading-none">+</span>
                  New Run
                </button>
              )}
              <StatusBadge status={run.status} />
              <span>{startedAt}</span>
              {run.duration_secs !== null && (
                <span className="text-gray-400">Duration: {formatDuration(run.duration_secs)}</span>
              )}
            </div>
          </div>

          {/* Error banner */}
          {run.status === 'error' && (
            <div className="mt-4 flex items-center gap-2 px-3 py-2 bg-red-900/30 border border-red-800/60 rounded-lg text-xs text-red-300">
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M12 3a9 9 0 100 18A9 9 0 0012 3z" />
              </svg>
              <span>
                Inference failed — check the developer console (Ctrl+Shift+D) for error details
              </span>
            </div>
          )}

          {/* Partial results banner */}
          {isPartial && (
            <div className="mt-4 flex items-center gap-2 px-3 py-2 bg-amber-900/30 border border-amber-800/60 rounded-lg text-xs text-amber-300">
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M12 3a9 9 0 100 18A9 9 0 0012 3z" />
              </svg>
              <span>
                Partial results — {partialPct}% of samples evaluated before cancellation
              </span>
            </div>
          )}
        </div>

        {/* ----------------------------------------------------------------
            Section 2 — Top-Level Metrics
        ---------------------------------------------------------------- */}
        <div>
          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
            Overall Metrics
          </h3>
          <MetricsSection metrics={run.metrics} taskType={run.task_type} />
        </div>

        {/* ----------------------------------------------------------------
            Section 3 — Per-Class Performance
        ---------------------------------------------------------------- */}
        <div>
          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
            Per-Class Breakdown
            {run.per_class.length > 0 && (
              <span className="normal-case ml-2 text-gray-600 font-normal">
                ({run.per_class.length} classes)
              </span>
            )}
          </h3>

          {run.per_class.length === 0 ? (
            <div className="flex items-center justify-center h-24 text-sm text-gray-600 bg-gray-900 border border-gray-800 rounded-xl">
              No per-class data available
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4" style={{ minHeight: '340px' }}>
              {/* Left: sortable table */}
              <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
                <PerClassTable data={run.per_class} />
              </div>
              {/* Right: bar chart */}
              <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 overflow-hidden">
                <PerClassBarChart data={run.per_class} />
              </div>
            </div>
          )}
        </div>

        {/* ----------------------------------------------------------------
            Section 4 — Confusion Matrix (interactive canvas)
        ---------------------------------------------------------------- */}
        <div id="confusion-matrix-slot">
          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
            Confusion Matrix
            {run.confusion_matrix.length > 0 && (
              <span className="normal-case ml-2 text-gray-600 font-normal">
                ({run.confusion_matrix.length} classes)
              </span>
            )}
          </h3>

          {run.task_type === 'detection' ? (
            /* Detection runs don't produce a confusion matrix */
            <div className="flex items-center justify-center h-24 text-sm text-gray-500 bg-gray-900 border border-gray-800 rounded-xl px-6 text-center">
              Confusion matrix is available for classification tasks. Detection tasks use mAP metrics above.
            </div>
          ) : run.confusion_matrix.length === 0 ? (
            /* Classification run with no matrix data yet */
            <div className="flex items-center justify-center h-32 bg-gray-900 border border-gray-800 rounded-xl text-sm text-gray-600 border-dashed">
              No confusion matrix data available
            </div>
          ) : (
            /* Classification run with matrix data */
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 relative overflow-hidden">
              <ConfusionMatrix
                matrix={run.confusion_matrix}
                classNames={classNames}
                onCellClick={(trueClass, predClass) =>
                  setSelectedCell({ trueClass, predClass })
                }
                selectedCell={selectedCell}
              />
              {selectedCell !== null && (
                <CellDrilldownPanel
                  trueClass={selectedCell.trueClass}
                  predClass={selectedCell.predClass}
                  className={{
                    true: classNames[selectedCell.trueClass] ?? `Class ${selectedCell.trueClass}`,
                    pred: classNames[selectedCell.predClass] ?? `Class ${selectedCell.predClass}`,
                  }}
                  predictions={run.predictions}
                  onClose={() => setSelectedCell(null)}
                />
              )}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
