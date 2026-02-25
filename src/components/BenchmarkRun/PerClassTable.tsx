import { useState } from "react";
import type { PerClassMetric } from "../../lib/runs";

type SortKey = keyof Pick<PerClassMetric, 'class_name' | 'precision' | 'recall' | 'f1' | 'support'>;
type SortDir = 'asc' | 'desc';

interface PerClassTableProps {
  data: PerClassMetric[];
  onClassSelect?: (classIndex: number) => void;
}

function SortArrow({ dir }: { dir: SortDir }) {
  return (
    <span className="ml-1 text-blue-400">
      {dir === 'asc' ? '▲' : '▼'}
    </span>
  );
}

export function PerClassTable({ data, onClassSelect }: PerClassTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>('f1');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  function handleSortClick(key: SortKey) {
    if (key === sortKey) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'class_name' ? 'asc' : 'desc');
    }
  }

  const sorted = [...data].sort((a, b) => {
    const av = a[sortKey];
    const bv = b[sortKey];
    let cmp = 0;
    if (typeof av === 'string' && typeof bv === 'string') {
      cmp = av.localeCompare(bv);
    } else if (typeof av === 'number' && typeof bv === 'number') {
      cmp = av - bv;
    }
    return sortDir === 'asc' ? cmp : -cmp;
  });

  type ColDef = { key: SortKey; label: string; numeric: boolean };
  const columns: ColDef[] = [
    { key: 'class_name', label: 'Class', numeric: false },
    { key: 'precision', label: 'Precision', numeric: true },
    { key: 'recall', label: 'Recall', numeric: true },
    { key: 'f1', label: 'F1', numeric: true },
    { key: 'support', label: 'Support', numeric: true },
  ];

  const hasScroll = data.length > 20;

  return (
    <div className="flex flex-col min-h-0">
      <table className="w-full text-sm border-collapse bg-gray-900">
        <thead className="sticky top-0 z-10">
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                onClick={() => handleSortClick(col.key)}
                className={`px-3 py-2 text-left text-xs font-medium text-gray-400 border-b border-gray-800 cursor-pointer select-none hover:text-gray-200 transition-colors ${
                  col.numeric ? 'text-right' : 'text-left'
                }`}
                style={{ textAlign: col.numeric ? 'right' : 'left' }}
              >
                {col.label}
                {sortKey === col.key && <SortArrow dir={sortDir} />}
              </th>
            ))}
          </tr>
        </thead>
      </table>
      <div className={hasScroll ? 'overflow-y-auto' : ''} style={hasScroll ? { maxHeight: '480px' } : {}}>
        <table className="w-full text-sm border-collapse bg-gray-900">
          <tbody>
            {sorted.map((row, idx) => (
              <tr
                key={row.class_index}
                onClick={() => onClassSelect?.(row.class_index)}
                className={`border-b border-gray-800 transition-colors cursor-pointer hover:bg-blue-900/20 ${
                  idx % 2 === 0 ? 'bg-gray-900' : 'bg-gray-800/50'
                } ${onClassSelect ? 'cursor-pointer' : 'cursor-default'}`}
              >
                <td className="px-3 py-1.5 text-left text-gray-200 max-w-[120px] truncate" title={row.class_name}>
                  {row.class_name}
                </td>
                <td className="px-3 py-1.5 text-right text-gray-300 tabular-nums">
                  {(row.precision * 100).toFixed(1)}%
                </td>
                <td className="px-3 py-1.5 text-right text-gray-300 tabular-nums">
                  {(row.recall * 100).toFixed(1)}%
                </td>
                <td className="px-3 py-1.5 text-right text-gray-300 tabular-nums font-medium">
                  {(row.f1 * 100).toFixed(1)}%
                </td>
                <td className="px-3 py-1.5 text-right text-gray-400 tabular-nums">
                  {row.support.toLocaleString()}
                </td>
              </tr>
            ))}
            {sorted.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-xs text-gray-600">
                  No per-class data
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
