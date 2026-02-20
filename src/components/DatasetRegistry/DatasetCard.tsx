import { useState } from 'react';
import { Dataset, formatDatasetFormat, formatBadgeColor } from '../../lib/datasets';

interface DatasetCardProps {
  dataset: Dataset;
  isSelected: boolean;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
}

export function DatasetCard({ dataset, isSelected, onSelect, onRemove }: DatasetCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  const badgeLabel = formatDatasetFormat(dataset.format);
  const badgeClass = formatBadgeColor(dataset.format);

  function handleRemoveClick(e: React.MouseEvent) {
    e.stopPropagation();
    setMenuOpen(false);
    onRemove(dataset.id);
  }

  function handleMenuToggle(e: React.MouseEvent) {
    e.stopPropagation();
    setMenuOpen((prev) => !prev);
  }

  const sampleCount = dataset.sample_count.toLocaleString();
  const classCount = dataset.class_names.length;

  return (
    <div
      className={`relative group px-3 py-2 cursor-pointer transition-colors border-l-2 ${
        isSelected
          ? 'bg-gray-800 border-l-blue-500'
          : 'bg-transparent border-l-transparent hover:bg-gray-800/60'
      }`}
      onClick={() => onSelect(dataset.id)}
    >
      {/* Top row: name + HF badge + kebab menu */}
      <div className="flex items-center justify-between gap-2">
        <span
          className="text-sm font-medium text-gray-100 truncate flex-1"
          title={dataset.display_name}
        >
          {dataset.display_name}
        </span>

        {/* HuggingFace source badge */}
        {dataset.source === 'huggingface' && (
          <span className="flex-shrink-0 text-[10px] px-1 py-0.5 rounded bg-yellow-500/20 text-yellow-400 border border-yellow-500/40 font-medium">
            HF
          </span>
        )}

        {/* Kebab menu button — visible on hover or when menu is open */}
        <button
          className={`flex-shrink-0 p-1 rounded text-gray-500 hover:text-gray-300 transition-opacity ${
            menuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          }`}
          onClick={handleMenuToggle}
          title="Dataset options"
        >
          <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
            <circle cx="10" cy="4" r="1.5" />
            <circle cx="10" cy="10" r="1.5" />
            <circle cx="10" cy="16" r="1.5" />
          </svg>
        </button>

        {/* Dropdown menu */}
        {menuOpen && (
          <>
            {/* Click-outside overlay */}
            <div
              className="fixed inset-0 z-10"
              onClick={(e) => { e.stopPropagation(); setMenuOpen(false); }}
            />
            <div className="absolute right-2 top-7 z-20 min-w-[160px] bg-gray-800 border border-gray-700 rounded-lg shadow-xl py-1">
              <button
                className="w-full text-left px-3 py-1.5 text-sm text-red-400 hover:bg-gray-700 transition-colors"
                onClick={handleRemoveClick}
              >
                Remove from registry
              </button>
            </div>
          </>
        )}
      </div>

      {/* Bottom row: format badge, sample count, class count */}
      <div className="flex items-center gap-2 mt-1 flex-wrap">
        <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${badgeClass}`}>
          {badgeLabel}
        </span>
        <span className="text-[11px] text-gray-400">
          {sampleCount} samples
        </span>
        {classCount > 0 && (
          <span className="text-[11px] text-gray-500">
            {classCount} {classCount === 1 ? 'class' : 'classes'}
          </span>
        )}
      </div>
    </div>
  );
}
