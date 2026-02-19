import { useState } from 'react';
import { Model, formatParams, formatBytes } from '../../lib/models';

interface ModelCardProps {
  model: Model;
  isSelected: boolean;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
}

// Format badge colors per format type
const FORMAT_BADGE: Record<string, { label: string; className: string }> = {
  'pytorch-state-dict': { label: 'PyTorch', className: 'bg-orange-500/20 text-orange-400 border border-orange-500/40' },
  'pytorch-torchscript': { label: 'TorchScript', className: 'bg-orange-500/20 text-orange-400 border border-orange-500/40' },
  onnx: { label: 'ONNX', className: 'bg-blue-500/20 text-blue-400 border border-blue-500/40' },
  safetensors: { label: 'SafeTensors', className: 'bg-green-500/20 text-green-400 border border-green-500/40' },
};

const DEFAULT_BADGE = { label: 'Unknown', className: 'bg-gray-500/20 text-gray-400 border border-gray-500/40' };

export function ModelCard({ model, isSelected, onSelect, onRemove }: ModelCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const badge = FORMAT_BADGE[model.format] ?? DEFAULT_BADGE;
  const params = model.metadata?.total_parameters ?? 0;
  const archType = model.metadata?.architecture_type ?? 'unknown';

  function handleRemoveClick(e: React.MouseEvent) {
    e.stopPropagation();
    setMenuOpen(false);
    onRemove(model.id);
  }

  function handleMenuToggle(e: React.MouseEvent) {
    e.stopPropagation();
    setMenuOpen((prev) => !prev);
  }

  return (
    <div
      className={`relative group px-3 py-2 cursor-pointer transition-colors border-l-2 ${
        isSelected
          ? 'bg-gray-800 border-l-blue-500'
          : 'bg-transparent border-l-transparent hover:bg-gray-800/60'
      }`}
      onClick={() => onSelect(model.id)}
    >
      {/* Top row: name + kebab menu */}
      <div className="flex items-center justify-between gap-2">
        <span
          className="text-sm font-medium text-gray-100 truncate flex-1"
          title={model.display_name}
        >
          {model.display_name}
        </span>

        {/* Kebab menu button — visible on hover or when menu is open */}
        <button
          className={`flex-shrink-0 p-1 rounded text-gray-500 hover:text-gray-300 transition-opacity ${
            menuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          }`}
          onClick={handleMenuToggle}
          title="Model options"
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

      {/* Bottom row: format badge, params, arch, size */}
      <div className="flex items-center gap-2 mt-1 flex-wrap">
        <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${badge.className}`}>
          {badge.label}
        </span>
        {params > 0 && (
          <span className="text-[11px] text-gray-400">
            {formatParams(params)}
          </span>
        )}
        {archType && archType !== 'unknown' && (
          <span className="text-[11px] text-gray-500 capitalize">{archType}</span>
        )}
        <span className="text-[11px] text-gray-500 ml-auto">
          {formatBytes(model.file_size_bytes)}
        </span>
        {model.source === 'huggingface' && (
          <span className="text-[10px] text-purple-400">hub</span>
        )}
      </div>
    </div>
  );
}
