import { useState } from 'react';
import type { Model } from '../../lib/models';
import type { Dataset } from '../../lib/datasets';
import type { Run } from '../../lib/runs';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface RunSetupPanelProps {
  models: Model[];
  datasets: Dataset[];
  onStartRun: (
    modelId: string,
    datasetId: string,
    displayName?: string,
    batchSize?: number,
    device?: string,
  ) => Promise<Run>;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function generateRunName(modelName: string, datasetName: string): string {
  const date = new Date();
  const month = date.toLocaleString('en-US', { month: 'short' });
  const day = date.getDate();
  const shortModel = modelName.length > 16 ? modelName.slice(0, 16) : modelName;
  const shortDataset = datasetName.length > 16 ? datasetName.slice(0, 16) : datasetName;
  return `${shortModel} x ${shortDataset} -- ${month} ${day}`;
}

function formatBadge(format: string): string {
  switch (format.toLowerCase()) {
    case 'pytorch-torchscript': return 'TorchScript';
    case 'pytorch-state-dict': return 'State Dict';
    case 'onnx': return 'ONNX';
    case 'safetensors': return 'SafeTensors';
    default: return format.toUpperCase();
  }
}

function formatBadgeColor(format: string): string {
  switch (format.toLowerCase()) {
    case 'pytorch-torchscript': return 'bg-blue-900 text-blue-300';
    case 'onnx': return 'bg-green-900 text-green-300';
    case 'safetensors': return 'bg-red-900 text-red-300';
    case 'pytorch-state-dict': return 'bg-purple-900 text-purple-300';
    default: return 'bg-gray-700 text-gray-300';
  }
}

function datasetFormatColor(format: string): string {
  switch (format.toLowerCase()) {
    case 'coco': return 'bg-teal-900 text-teal-300';
    case 'voc': return 'bg-amber-900 text-amber-300';
    case 'imagenet': return 'bg-purple-900 text-purple-300';
    case 'huggingface': return 'bg-orange-900 text-orange-300';
    default: return 'bg-gray-700 text-gray-300';
  }
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function RunSetupPanel({ models, datasets, onStartRun }: RunSetupPanelProps) {
  const [selectedModelId, setSelectedModelId] = useState<string>('');
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('');
  const [runName, setRunName] = useState<string>('');
  const [batchSize, setBatchSize] = useState<number>(16);
  const [device, setDevice] = useState<string>('cpu');
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedModel = models.find((m) => m.id === selectedModelId) ?? null;
  const selectedDataset = datasets.find((d) => d.id === selectedDatasetId) ?? null;

  const isSafetensors = selectedModel?.format === 'safetensors';
  const canStart = selectedModelId !== '' && selectedDatasetId !== '' && !isSafetensors && !starting;

  const autoRunName =
    selectedModel && selectedDataset
      ? generateRunName(selectedModel.display_name, selectedDataset.display_name)
      : 'Select a model and dataset';

  async function handleStart() {
    if (!canStart) return;
    setError(null);
    setStarting(true);
    try {
      const name = runName.trim() !== '' ? runName.trim() : undefined;
      await onStartRun(selectedModelId, selectedDatasetId, name, batchSize, device);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStarting(false);
    }
    // Note: do NOT setStarting(false) on success — App.tsx will transition to RunProgressDashboard
  }

  return (
    <div className="h-full overflow-y-auto bg-gray-950 p-6">
      <div className="max-w-xl mx-auto">
        <h2 className="text-lg font-semibold text-white mb-1">New Benchmark Run</h2>
        <p className="text-sm text-gray-400 mb-6">
          Select a model and dataset to start inference evaluation.
          Task type (classification or detection) is auto-detected from dataset format.
        </p>

        {/* Model dropdown */}
        <div className="mb-4">
          <label className="block text-xs font-medium text-gray-400 mb-1.5">
            Model
          </label>
          {models.length === 0 ? (
            <p className="text-xs text-gray-500 bg-gray-900 border border-gray-700 rounded px-3 py-2">
              No models loaded. Add a model in the Models tab first.
            </p>
          ) : (
            <select
              value={selectedModelId}
              onChange={(e) => setSelectedModelId(e.target.value)}
              className="w-full bg-gray-900 border border-gray-700 rounded px-3 py-2 text-sm text-gray-100 focus:outline-none focus:border-blue-500 transition-colors"
            >
              <option value="">-- Select a model --</option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.display_name} [{formatBadge(m.format)}]
                </option>
              ))}
            </select>
          )}
          {selectedModel && (
            <div className="flex items-center gap-2 mt-1.5">
              <span className={`text-xs font-mono px-1.5 py-0.5 rounded ${formatBadgeColor(selectedModel.format)}`}>
                {formatBadge(selectedModel.format)}
              </span>
              <span className="text-xs text-gray-500">
                {selectedModel.metadata?.total_parameters
                  ? `${(selectedModel.metadata.total_parameters / 1e6).toFixed(1)}M params`
                  : 'Parameters unknown'}
              </span>
            </div>
          )}
        </div>

        {/* SafeTensors warning */}
        {isSafetensors && (
          <div className="mb-4 px-3 py-2 bg-red-950 border border-red-800 rounded text-xs text-red-300">
            SafeTensors format stores weights only (no architecture). Inference requires
            the model class definition — use TorchScript or ONNX format for benchmarking.
          </div>
        )}

        {/* Dataset dropdown */}
        <div className="mb-4">
          <label className="block text-xs font-medium text-gray-400 mb-1.5">
            Dataset
          </label>
          {datasets.length === 0 ? (
            <p className="text-xs text-gray-500 bg-gray-900 border border-gray-700 rounded px-3 py-2">
              No datasets loaded. Add a dataset in the Datasets tab first.
            </p>
          ) : (
            <select
              value={selectedDatasetId}
              onChange={(e) => setSelectedDatasetId(e.target.value)}
              className="w-full bg-gray-900 border border-gray-700 rounded px-3 py-2 text-sm text-gray-100 focus:outline-none focus:border-blue-500 transition-colors"
            >
              <option value="">-- Select a dataset --</option>
              {datasets.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.display_name} [{d.format.toUpperCase()}] ({d.sample_count} samples)
                </option>
              ))}
            </select>
          )}
          {selectedDataset && (
            <div className="flex items-center gap-2 mt-1.5">
              <span className={`text-xs font-mono px-1.5 py-0.5 rounded ${datasetFormatColor(selectedDataset.format)}`}>
                {selectedDataset.format.toUpperCase()}
              </span>
              <span className="text-xs text-gray-500">
                {selectedDataset.sample_count.toLocaleString()} samples
                {' · Task: '}
                {['coco', 'voc'].includes(selectedDataset.format.toLowerCase())
                  ? 'Detection'
                  : 'Classification'}
              </span>
            </div>
          )}
        </div>

        {/* Run name */}
        <div className="mb-4">
          <label className="block text-xs font-medium text-gray-400 mb-1.5">
            Run Name <span className="text-gray-600">(optional)</span>
          </label>
          <input
            type="text"
            value={runName}
            onChange={(e) => setRunName(e.target.value)}
            placeholder={autoRunName}
            className="w-full bg-gray-900 border border-gray-700 rounded px-3 py-2 text-sm text-gray-100 placeholder-gray-600 focus:outline-none focus:border-blue-500 transition-colors"
          />
        </div>

        {/* Batch size + Device row */}
        <div className="flex gap-4 mb-6">
          <div className="flex-1">
            <label className="block text-xs font-medium text-gray-400 mb-1.5">
              Batch Size
            </label>
            <input
              type="number"
              value={batchSize}
              onChange={(e) => setBatchSize(Math.max(1, Math.min(128, Number(e.target.value))))}
              min={1}
              max={128}
              className="w-full bg-gray-900 border border-gray-700 rounded px-3 py-2 text-sm text-gray-100 focus:outline-none focus:border-blue-500 transition-colors"
            />
          </div>
          <div className="flex-1">
            <label className="block text-xs font-medium text-gray-400 mb-1.5">
              Device
            </label>
            <div className="flex gap-2">
              {(['cpu', 'cuda', 'mps'] as const).map((d) => (
                <button
                  key={d}
                  onClick={() => setDevice(d)}
                  className={`flex-1 py-2 text-xs font-medium rounded border transition-colors ${
                    device === d
                      ? 'bg-blue-600 border-blue-500 text-white'
                      : 'bg-gray-900 border-gray-700 text-gray-400 hover:border-gray-500 hover:text-gray-200'
                  }`}
                >
                  {d.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Error */}
        {error && (
          <div className="mb-4 px-3 py-2 bg-red-950 border border-red-800 rounded text-xs text-red-300">
            {error}
          </div>
        )}

        {/* Start button */}
        <button
          onClick={handleStart}
          disabled={!canStart}
          className={`w-full py-2.5 text-sm font-semibold rounded transition-colors ${
            canStart
              ? 'bg-blue-600 hover:bg-blue-500 text-white'
              : 'bg-gray-800 text-gray-600 cursor-not-allowed'
          }`}
        >
          {starting ? 'Starting...' : 'Start Benchmark'}
        </button>

        {!canStart && !isSafetensors && (
          <p className="text-xs text-gray-600 text-center mt-2">
            Select a model and dataset to enable
          </p>
        )}
      </div>
    </div>
  );
}
