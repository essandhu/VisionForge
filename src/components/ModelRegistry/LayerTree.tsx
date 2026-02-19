import { useState, useMemo } from 'react';
import { LayerEntry, formatParams } from '../../lib/models';

interface LayerTreeProps {
  layers: LayerEntry[];
}

const INITIAL_DISPLAY = 50;

function formatShape(shape?: number[]): string {
  if (!shape || shape.length === 0) return '—';
  return `[${shape.join(', ')}]`;
}

function formatDtype(dtype?: string): string {
  if (!dtype) return '—';
  return dtype;
}

export function LayerTree({ layers }: LayerTreeProps) {
  const [filter, setFilter] = useState('');
  const [showAll, setShowAll] = useState(false);

  const filtered = useMemo(() => {
    if (!filter.trim()) return layers;
    const q = filter.toLowerCase();
    return layers.filter((l) => l.name.toLowerCase().includes(q));
  }, [layers, filter]);

  const displayed = showAll ? filtered : filtered.slice(0, INITIAL_DISPLAY);
  const hasMore = filtered.length > INITIAL_DISPLAY && !showAll;

  // Determine if we should show op_type column (ONNX models have it)
  const hasOpType = layers.some((l) => l.op_type);

  if (layers.length === 0) {
    return (
      <p className="text-xs text-gray-500 italic px-1">No layer information available.</p>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {/* Filter input */}
      <div className="relative">
        <svg
          className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-500 pointer-events-none"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z"
          />
        </svg>
        <input
          type="text"
          value={filter}
          onChange={(e) => { setFilter(e.target.value); setShowAll(false); }}
          placeholder="Filter layers by name…"
          className="w-full pl-8 pr-3 py-1.5 text-xs bg-gray-800 border border-gray-700 rounded-lg text-gray-200 placeholder-gray-500 focus:outline-none focus:border-blue-500 transition-colors"
        />
        {filter && (
          <button
            onClick={() => setFilter('')}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300"
          >
            <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
              <path
                fillRule="evenodd"
                d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                clipRule="evenodd"
              />
            </svg>
          </button>
        )}
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-lg border border-gray-800">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-gray-800 z-10">
            <tr>
              <th className="text-left px-3 py-2 text-gray-400 font-medium font-mono w-1/2">
                Name
              </th>
              <th className="text-left px-3 py-2 text-gray-400 font-medium font-mono">
                Shape
              </th>
              <th className="text-left px-3 py-2 text-gray-400 font-medium">
                Dtype
              </th>
              <th className="text-right px-3 py-2 text-gray-400 font-medium">
                Params
              </th>
              {hasOpType && (
                <th className="text-left px-3 py-2 text-gray-400 font-medium">
                  Op Type
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {displayed.map((layer, idx) => (
              <tr
                key={layer.name}
                className={idx % 2 === 0 ? 'bg-gray-950' : 'bg-gray-900/60'}
              >
                <td
                  className="px-3 py-1.5 font-mono text-gray-300 truncate max-w-[200px]"
                  title={layer.name}
                >
                  {layer.name}
                </td>
                <td className="px-3 py-1.5 font-mono text-gray-400 whitespace-nowrap">
                  {formatShape(layer.shape)}
                </td>
                <td className="px-3 py-1.5 text-gray-400 whitespace-nowrap">
                  {formatDtype(layer.dtype)}
                </td>
                <td className="px-3 py-1.5 text-right text-gray-400 whitespace-nowrap">
                  {layer.params != null ? formatParams(layer.params) : '—'}
                </td>
                {hasOpType && (
                  <td className="px-3 py-1.5 text-gray-400 whitespace-nowrap">
                    {layer.op_type ?? '—'}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Show more / filter count */}
      <div className="flex items-center justify-between text-xs text-gray-500 px-1">
        <span>
          {filter
            ? `${filtered.length} of ${layers.length} layers match`
            : `${layers.length} total layers`}
        </span>
        {hasMore && (
          <button
            onClick={() => setShowAll(true)}
            className="text-blue-400 hover:text-blue-300 transition-colors underline underline-offset-2"
          >
            Show all ({filtered.length})
          </button>
        )}
        {showAll && filtered.length > INITIAL_DISPLAY && (
          <button
            onClick={() => setShowAll(false)}
            className="text-gray-400 hover:text-gray-300 transition-colors underline underline-offset-2"
          >
            Collapse
          </button>
        )}
      </div>
    </div>
  );
}
