import { useState, useEffect } from 'react';
import { Dataset, formatDatasetFormat, formatBadgeColor } from '../../lib/datasets';
import { DatasetBrowser } from './DatasetBrowser';

interface DatasetDetailProps {
  dataset: Dataset;
  onRemove: (id: string) => void;
}

// ── Stat card ─────────────────────────────────────────────────────────────────

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-gray-900 border border-gray-800 rounded-xl px-4 py-3 flex flex-col gap-1">
      <span className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider">
        {label}
      </span>
      <span className="text-sm text-gray-200 font-medium break-all">{value}</span>
    </div>
  );
}

// ── Per-class color helper (matches DatasetBrowser palette) ───────────────────

const COLOR_PALETTE = [
  '#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6',
  '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899', '#f43f5e',
  '#84cc16', '#10b981', '#0ea5e9', '#6366f1', '#a855f7',
  '#d946ef', '#fb923c', '#facc15', '#4ade80', '#2dd4bf',
];

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function colorForClass(className: string): string {
  return COLOR_PALETTE[hashString(className) % COLOR_PALETTE.length];
}

// ── Class breakdown ───────────────────────────────────────────────────────────

interface ClassBreakdownItem {
  name: string;
  count: number;
}

function ClassBreakdown({ items }: { items: ClassBreakdownItem[] }) {
  const [expanded, setExpanded] = useState(false);
  const MAX_VISIBLE = 20;

  const sorted = [...items].sort((a, b) => b.count - a.count);
  const visible = expanded ? sorted : sorted.slice(0, MAX_VISIBLE);
  const hasMore = sorted.length > MAX_VISIBLE;

  return (
    <div className="space-y-1">
      {visible.map((item) => {
        const color = colorForClass(item.name);
        return (
          <div key={item.name} className="flex items-center gap-2 py-0.5">
            <div
              className="w-2 h-2 rounded-full flex-shrink-0"
              style={{ backgroundColor: color }}
            />
            <span className="flex-1 text-xs text-gray-300 truncate">{item.name}</span>
            <span className="text-xs text-gray-500 font-mono flex-shrink-0">
              {item.count.toLocaleString()}
            </span>
          </div>
        );
      })}
      {hasMore && (
        <button
          onClick={() => setExpanded((v) => !v)}
          className="text-xs text-blue-400 hover:text-blue-300 transition-colors mt-1"
        >
          {expanded ? 'Show less' : `Show all ${sorted.length} classes`}
        </button>
      )}
    </div>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function extractClassBreakdown(dataset: Dataset): ClassBreakdownItem[] {
  const meta = dataset.metadata;

  // Try metadata.class_counts map: { className: count }
  if (meta.class_counts && typeof meta.class_counts === 'object') {
    const counts = meta.class_counts as Record<string, number>;
    return Object.entries(counts).map(([name, count]) => ({ name, count }));
  }

  // Fallback: use class_names list with count=0
  return dataset.class_names.map((name) => ({ name, count: 0 }));
}

function formatTimestamp(ts: string): string {
  try {
    return new Date(ts).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return ts;
  }
}

// ── Main component ────────────────────────────────────────────────────────────

export function DatasetDetail({ dataset, onRemove }: DatasetDetailProps) {
  const badgeLabel = formatDatasetFormat(dataset.format);
  const badgeClass = formatBadgeColor(dataset.format);

  const [confirmRemove, setConfirmRemove] = useState(false);
  const [classBreakdownOpen, setClassBreakdownOpen] = useState(false);

  // Reset state when dataset changes
  useEffect(() => {
    setConfirmRemove(false);
    setClassBreakdownOpen(false);
  }, [dataset.id]);

  const classBreakdown = extractClassBreakdown(dataset);
  const hasClassCounts = classBreakdown.some((item) => item.count > 0);

  function handleRemoveClick() {
    if (confirmRemove) {
      onRemove(dataset.id);
    } else {
      setConfirmRemove(true);
    }
  }

  return (
    <div className="h-full overflow-y-auto bg-gray-950">
      <div className="max-w-4xl mx-auto p-6 space-y-6">

        {/* ── Header ─────────────────────────────────────────────────────── */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-bold text-gray-100 truncate">
              {dataset.display_name}
            </h1>

            {/* Badges */}
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${badgeClass}`}>
                {badgeLabel}
              </span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-gray-800 text-gray-400 border border-gray-700">
                {dataset.source === 'huggingface' ? 'HuggingFace' : 'Local'}
              </span>
            </div>
          </div>

          {/* Remove button */}
          <div className="flex-shrink-0">
            {confirmRemove ? (
              <div className="flex items-center gap-2">
                <span className="text-xs text-red-400">Are you sure?</span>
                <button
                  onClick={handleRemoveClick}
                  className="px-3 py-1.5 text-xs bg-red-600 hover:bg-red-500 text-white rounded-lg transition-colors font-medium"
                >
                  Remove
                </button>
                <button
                  onClick={() => setConfirmRemove(false)}
                  className="px-3 py-1.5 text-xs bg-gray-700 hover:bg-gray-600 text-gray-300 rounded-lg transition-colors"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                onClick={handleRemoveClick}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-red-400 hover:text-red-300 hover:bg-red-950/30 rounded-lg transition-colors border border-red-900/50"
                title="Remove from registry"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                  />
                </svg>
                Remove
              </button>
            )}
          </div>
        </div>

        {/* ── Root path ───────────────────────────────────────────────────── */}
        <section>
          <p className="text-xs font-mono text-gray-500 break-all bg-gray-900 border border-gray-800 rounded-lg px-3 py-2">
            {dataset.root_path}
          </p>
          <p className="text-[11px] text-gray-600 mt-1">
            Added {formatTimestamp(dataset.created_at)}
            {dataset.updated_at !== dataset.created_at && (
              <span> · Updated {formatTimestamp(dataset.updated_at)}</span>
            )}
          </p>
        </section>

        {/* ── Stats grid ──────────────────────────────────────────────────── */}
        <section>
          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
            Summary
          </h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatCard
              label="Samples"
              value={dataset.sample_count.toLocaleString()}
            />
            <StatCard
              label="Classes"
              value={String(dataset.class_names.length)}
            />
            <StatCard
              label="Format"
              value={badgeLabel}
            />
            <StatCard
              label="Source"
              value={dataset.source === 'huggingface' ? 'HuggingFace' : 'Local'}
            />
          </div>
        </section>

        {/* ── Class breakdown ─────────────────────────────────────────────── */}
        {dataset.class_names.length > 0 && (
          <section>
            <button
              onClick={() => setClassBreakdownOpen((prev) => !prev)}
              className="flex items-center gap-2 w-full text-left group"
            >
              <svg
                className={`w-4 h-4 text-gray-500 transition-transform ${classBreakdownOpen ? 'rotate-90' : ''}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
              <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider group-hover:text-gray-400 transition-colors">
                Class Breakdown ({dataset.class_names.length})
              </h3>
            </button>

            {classBreakdownOpen && (
              <div className="mt-3 bg-gray-900 border border-gray-800 rounded-xl px-4 py-3">
                {hasClassCounts ? (
                  <ClassBreakdown items={classBreakdown} />
                ) : (
                  <div className="space-y-1">
                    {dataset.class_names.map((name) => {
                      const color = colorForClass(name);
                      return (
                        <div key={name} className="flex items-center gap-2 py-0.5">
                          <div
                            className="w-2 h-2 rounded-full flex-shrink-0"
                            style={{ backgroundColor: color }}
                          />
                          <span className="text-xs text-gray-300">{name}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* ── Dataset Browser ─────────────────────────────────────────────── */}
        <section>
          <DatasetBrowser
            datasetId={dataset.id}
            sampleCount={dataset.sample_count}
            classNames={dataset.class_names}
            metadata={dataset.metadata}
          />
        </section>

      </div>
    </div>
  );
}
