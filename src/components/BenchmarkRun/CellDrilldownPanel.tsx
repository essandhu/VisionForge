import type { SamplePrediction } from "../../lib/runs";

interface CellDrilldownPanelProps {
  trueClass: number;
  predClass: number;
  className: { true: string; pred: string };
  predictions: SamplePrediction[];
  onClose: () => void;
}

export function CellDrilldownPanel({
  trueClass,
  predClass,
  className,
  predictions,
  onClose,
}: CellDrilldownPanelProps) {
  // Filter predictions for this cell and sort by confidence descending
  const matching = predictions
    .filter((p) => p.true_class === trueClass && p.pred_class === predClass)
    .sort((a, b) => b.confidence - a.confidence);

  return (
    <div className="absolute top-0 right-0 h-full w-80 flex flex-col bg-gray-900 border-l border-gray-700 shadow-xl z-20">
      {/* Header */}
      <div className="flex items-start justify-between gap-2 px-4 py-3 border-b border-gray-700 shrink-0">
        <div className="flex flex-col gap-1 min-w-0">
          <h4 className="text-sm font-semibold text-white truncate">
            Cell Drill-down
          </h4>
          <p className="text-xs text-gray-400 truncate">
            <span className="text-green-400 font-medium">{className.true}</span>
            <span className="mx-1 text-gray-600">→</span>
            <span className="text-red-400 font-medium">{className.pred}</span>
          </p>
        </div>
        <button
          onClick={onClose}
          className="shrink-0 mt-0.5 p-1 rounded hover:bg-gray-700 text-gray-400 hover:text-white transition-colors"
          aria-label="Close drill-down panel"
        >
          <svg
            className="w-4 h-4"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M6 18L18 6M6 6l12 12"
            />
          </svg>
        </button>
      </div>

      {/* Sample count badge */}
      <div className="px-4 py-2 border-b border-gray-800 shrink-0">
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-gray-800 text-gray-300 border border-gray-700">
          {matching.length} {matching.length === 1 ? "sample" : "samples"}
        </span>
        {trueClass === predClass && (
          <span className="ml-2 text-xs text-blue-400">(correct predictions)</span>
        )}
      </div>

      {/* Scrollable prediction list */}
      <div className="flex-1 overflow-y-auto">
        {matching.length === 0 ? (
          <div className="flex items-center justify-center h-24 text-sm text-gray-600 px-4 text-center">
            No prediction data available for this cell
          </div>
        ) : (
          <ul className="divide-y divide-gray-800">
            {matching.map((p) => {
              const pct = (p.confidence * 100).toFixed(1);
              const barWidth = Math.round(p.confidence * 100);

              return (
                <li key={p.sample_index} className="px-4 py-2.5">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs text-gray-400">
                      Sample{" "}
                      <span className="font-mono text-gray-200">
                        #{p.sample_index}
                      </span>
                    </span>
                    <span className="text-xs font-medium text-white tabular-nums">
                      {pct}%
                    </span>
                  </div>
                  {/* Confidence bar */}
                  <div className="w-full h-1 bg-gray-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        trueClass === predClass
                          ? "bg-blue-500"
                          : "bg-red-500"
                      }`}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
