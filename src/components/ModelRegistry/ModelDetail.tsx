import { useState, useRef, useEffect } from 'react';
import { Model, ModelMetadata, formatParams, formatBytes } from '../../lib/models';
import { LayerTree } from './LayerTree';

interface ModelDetailProps {
  model: Model;
  onUpdate: (id: string, displayName?: string, tags?: string[]) => Promise<void>;
  onRemove: (id: string) => void;
}

// ── Format badge ─────────────────────────────────────────────────────────────

const FORMAT_BADGE: Record<string, { label: string; className: string }> = {
  'pytorch-state-dict': {
    label: 'PyTorch State Dict',
    className: 'bg-orange-500/20 text-orange-400 border border-orange-500/40',
  },
  'pytorch-torchscript': {
    label: 'TorchScript',
    className: 'bg-orange-500/20 text-orange-400 border border-orange-500/40',
  },
  onnx: {
    label: 'ONNX',
    className: 'bg-blue-500/20 text-blue-400 border border-blue-500/40',
  },
  safetensors: {
    label: 'SafeTensors',
    className: 'bg-green-500/20 text-green-400 border border-green-500/40',
  },
};

const DEFAULT_BADGE = {
  label: 'Unknown',
  className: 'bg-gray-500/20 text-gray-400 border border-gray-500/40',
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatArchType(a: string): string {
  if (!a || a === 'unknown') return 'Unknown';
  return a.toUpperCase();
}

function formatShapes(shapes: any[] | null): string {
  if (!shapes || shapes.length === 0) return 'Not available';
  return shapes
    .map((s) => {
      if (Array.isArray(s)) return `[${s.join(', ')}]`;
      if (s && typeof s === 'object' && 'shape' in s) {
        const label = s.name ? `${s.name}: ` : '';
        return `${label}[${Array.isArray(s.shape) ? s.shape.join(', ') : s.shape}]`;
      }
      return String(s);
    })
    .join(', ');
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

// ── Format-specific section ───────────────────────────────────────────────────

function FormatSpecificSection({
  format,
  meta,
}: {
  format: string;
  meta: ModelMetadata;
}) {
  const fs = meta.format_specific ?? {};

  if (format === 'onnx') {
    return (
      <section>
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
          ONNX Details
        </h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {fs.opset_version != null && (
            <StatCard label="Opset Version" value={String(fs.opset_version)} />
          )}
          {fs.ir_version != null && (
            <StatCard label="IR Version" value={String(fs.ir_version)} />
          )}
          {fs.producer_name && (
            <StatCard
              label="Producer"
              value={fs.producer_version ? `${fs.producer_name} ${fs.producer_version}` : fs.producer_name}
            />
          )}
          {fs.node_count != null && (
            <StatCard label="Node Count" value={String(fs.node_count)} />
          )}
        </div>
        {fs.metadata_props && Object.keys(fs.metadata_props).length > 0 && (
          <div className="mt-3">
            <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider mb-2">
              Metadata Properties
            </p>
            <div className="bg-gray-900 border border-gray-800 rounded-xl px-4 py-3 font-mono text-xs text-gray-400 space-y-1">
              {Object.entries(fs.metadata_props).map(([k, v]) => (
                <div key={k} className="flex gap-2">
                  <span className="text-gray-500">{k}:</span>
                  <span className="text-gray-300">{String(v)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    );
  }

  if (format === 'safetensors') {
    return (
      <section>
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
          SafeTensors Details
        </h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {fs.tensor_count != null && (
            <StatCard label="Tensor Count" value={String(fs.tensor_count)} />
          )}
        </div>
        {fs.custom_metadata && Object.keys(fs.custom_metadata).length > 0 && (
          <div className="mt-3">
            <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider mb-2">
              Custom Metadata
            </p>
            <div className="bg-gray-900 border border-gray-800 rounded-xl px-4 py-3 font-mono text-xs text-gray-400 space-y-1">
              {Object.entries(fs.custom_metadata).map(([k, v]) => (
                <div key={k} className="flex gap-2">
                  <span className="text-gray-500">{k}:</span>
                  <span className="text-gray-300">{String(v)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    );
  }

  if (format === 'pytorch-torchscript') {
    return (
      <section>
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
          TorchScript Details
        </h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <StatCard label="Scripted" value="Yes" />
          {fs.checkpoint_keys && Array.isArray(fs.checkpoint_keys) && (
            <StatCard
              label="Checkpoint Keys"
              value={fs.checkpoint_keys.join(', ') || 'None'}
            />
          )}
        </div>
      </section>
    );
  }

  if (format === 'pytorch-state-dict') {
    return (
      <section>
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
          PyTorch State Dict Details
        </h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {fs.state_dict_key_count != null && (
            <StatCard label="State Dict Keys" value={String(fs.state_dict_key_count)} />
          )}
          {fs.checkpoint_keys && Array.isArray(fs.checkpoint_keys) && fs.checkpoint_keys.length > 0 && (
            <StatCard
              label="Checkpoint Keys"
              value={fs.checkpoint_keys.join(', ')}
            />
          )}
        </div>
      </section>
    );
  }

  return null;
}

// ── Main component ────────────────────────────────────────────────────────────

export function ModelDetail({ model, onUpdate, onRemove }: ModelDetailProps) {
  const badge = FORMAT_BADGE[model.format] ?? DEFAULT_BADGE;
  const meta = model.metadata;
  const layerCount = meta?.layer_summary?.length ?? 0;

  // Editable name
  const [editingName, setEditingName] = useState(false);
  const [nameValue, setNameValue] = useState(model.display_name);
  const [nameSaving, setNameSaving] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  // Tag management
  const [tags, setTags] = useState<string[]>(model.tags ?? []);
  const [addingTag, setAddingTag] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const tagInputRef = useRef<HTMLInputElement>(null);

  // Remove confirmation
  const [confirmRemove, setConfirmRemove] = useState(false);

  // Layer tree expand
  const [layerTreeOpen, setLayerTreeOpen] = useState(false);

  // Sync state when model changes
  useEffect(() => {
    setNameValue(model.display_name);
    setTags(model.tags ?? []);
    setEditingName(false);
    setConfirmRemove(false);
    setAddingTag(false);
    setTagInput('');
    setLayerTreeOpen(false);
  }, [model.id]);

  // Focus inputs when activated
  useEffect(() => {
    if (editingName) nameInputRef.current?.focus();
  }, [editingName]);

  useEffect(() => {
    if (addingTag) tagInputRef.current?.focus();
  }, [addingTag]);

  // ── Name edit handlers ────────────────────────────────────────────────────

  async function saveName() {
    const trimmed = nameValue.trim();
    if (!trimmed || trimmed === model.display_name) {
      setNameValue(model.display_name);
      setEditingName(false);
      return;
    }
    setNameSaving(true);
    try {
      await onUpdate(model.id, trimmed, undefined);
    } finally {
      setNameSaving(false);
      setEditingName(false);
    }
  }

  function handleNameKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') saveName();
    if (e.key === 'Escape') {
      setNameValue(model.display_name);
      setEditingName(false);
    }
  }

  // ── Tag handlers ──────────────────────────────────────────────────────────

  async function addTag() {
    const trimmed = tagInput.trim();
    if (!trimmed || tags.includes(trimmed)) {
      setTagInput('');
      setAddingTag(false);
      return;
    }
    const newTags = [...tags, trimmed];
    const previousTags = tags;
    setTags(newTags);
    setTagInput('');
    setAddingTag(false);
    try {
      await onUpdate(model.id, undefined, newTags);
    } catch {
      // Revert optimistic update on backend failure
      setTags(previousTags);
    }
  }

  function handleTagKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') addTag();
    if (e.key === 'Escape') {
      setTagInput('');
      setAddingTag(false);
    }
  }

  async function removeTag(tag: string) {
    const newTags = tags.filter((t) => t !== tag);
    const previousTags = tags;
    setTags(newTags);
    try {
      await onUpdate(model.id, undefined, newTags);
    } catch {
      // Revert optimistic update on backend failure
      setTags(previousTags);
    }
  }

  // ── Remove handler ────────────────────────────────────────────────────────

  function handleRemoveClick() {
    if (confirmRemove) {
      onRemove(model.id);
    } else {
      setConfirmRemove(true);
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="h-full overflow-y-auto bg-gray-950">
      <div className="max-w-4xl mx-auto p-6 space-y-6">

        {/* ── Header ─────────────────────────────────────────────────────── */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1 min-w-0">
            {editingName ? (
              <div className="flex items-center gap-2">
                <input
                  ref={nameInputRef}
                  value={nameValue}
                  onChange={(e) => setNameValue(e.target.value)}
                  onBlur={saveName}
                  onKeyDown={handleNameKeyDown}
                  disabled={nameSaving}
                  className="text-2xl font-bold text-gray-100 bg-gray-800 border border-blue-500 rounded-lg px-3 py-1 w-full focus:outline-none disabled:opacity-50"
                />
                {nameSaving && (
                  <svg className="w-4 h-4 animate-spin text-blue-400 flex-shrink-0" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4l3-3-3-3v4a8 8 0 00-8 8h4z" />
                  </svg>
                )}
              </div>
            ) : (
              <button
                onClick={() => setEditingName(true)}
                className="group flex items-center gap-2 text-left"
                title="Click to edit name"
              >
                <h1 className="text-2xl font-bold text-gray-100 truncate">
                  {model.display_name}
                </h1>
                <svg
                  className="w-4 h-4 text-gray-600 group-hover:text-gray-400 transition-colors flex-shrink-0"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
                  />
                </svg>
              </button>
            )}

            {/* Badges */}
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${badge.className}`}>
                {badge.label}
              </span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-gray-800 text-gray-400 border border-gray-700">
                {model.source === 'huggingface' ? (
                  <span className="flex items-center gap-1">
                    <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 14H9V8h2v8zm4 0h-2V8h2v8z" />
                    </svg>
                    HuggingFace
                  </span>
                ) : (
                  'Local'
                )}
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

        {/* ── Tags ───────────────────────────────────────────────────────── */}
        <div className="flex items-center gap-2 flex-wrap">
          {tags.map((tag) => (
            <span
              key={tag}
              className="flex items-center gap-1 bg-gray-700 text-gray-300 rounded-full px-2 py-0.5 text-xs"
            >
              {tag}
              <button
                onClick={() => removeTag(tag)}
                className="text-gray-500 hover:text-gray-200 transition-colors ml-0.5"
                title={`Remove tag "${tag}"`}
              >
                <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                  <path
                    fillRule="evenodd"
                    d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                    clipRule="evenodd"
                  />
                </svg>
              </button>
            </span>
          ))}

          {addingTag ? (
            <input
              ref={tagInputRef}
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onBlur={addTag}
              onKeyDown={handleTagKeyDown}
              placeholder="Tag name…"
              className="bg-gray-800 border border-blue-500 rounded-full px-2 py-0.5 text-xs text-gray-200 focus:outline-none w-28"
            />
          ) : (
            <button
              onClick={() => setAddingTag(true)}
              className="flex items-center gap-1 bg-gray-800 hover:bg-gray-700 text-gray-500 hover:text-gray-300 rounded-full px-2 py-0.5 text-xs transition-colors border border-gray-700"
            >
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              Add tag
            </button>
          )}
        </div>

        {/* ── Summary stats grid ──────────────────────────────────────────── */}
        <section>
          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
            Summary
          </h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <StatCard
              label="Parameters"
              value={
                meta?.total_parameters
                  ? `${formatParams(meta.total_parameters)} parameters`
                  : 'Unknown'
              }
            />
            <StatCard label="File Size" value={formatBytes(model.file_size_bytes)} />
            <StatCard
              label="Architecture"
              value={meta?.architecture_type ? formatArchType(meta.architecture_type) : 'Unknown'}
            />
            <StatCard label="Format" value={badge.label} />
            <StatCard
              label="Input Shapes"
              value={meta ? formatShapes(meta.input_shapes) : 'Not available'}
            />
            <StatCard
              label="Output Shapes"
              value={meta ? formatShapes(meta.output_shapes) : 'Not available'}
            />
          </div>
        </section>

        {/* ── Format-specific section ─────────────────────────────────────── */}
        {meta && <FormatSpecificSection format={model.format} meta={meta} />}

        {/* ── Layer tree ──────────────────────────────────────────────────── */}
        <section>
          <button
            onClick={() => setLayerTreeOpen((prev) => !prev)}
            className="flex items-center gap-2 w-full text-left group"
          >
            <svg
              className={`w-4 h-4 text-gray-500 transition-transform ${layerTreeOpen ? 'rotate-90' : ''}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
            <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider group-hover:text-gray-400 transition-colors">
              Layers / Tensors ({layerCount})
            </h3>
          </button>

          {layerTreeOpen && meta?.layer_summary && (
            <div className="mt-3">
              <LayerTree layers={meta.layer_summary} />
            </div>
          )}
        </section>

        {/* ── File path ───────────────────────────────────────────────────── */}
        <section>
          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
            File Path
          </h3>
          <p className="text-xs font-mono text-gray-500 break-all bg-gray-900 border border-gray-800 rounded-lg px-3 py-2">
            {model.file_path}
          </p>
        </section>

      </div>
    </div>
  );
}
