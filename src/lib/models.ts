import { invoke } from '@tauri-apps/api/core';

// Model record shape matching the SQLite models table
export interface Model {
  id: string;
  project_id: string | null;
  display_name: string;
  source: 'local' | 'huggingface';
  format: 'pytorch-state-dict' | 'pytorch-torchscript' | 'onnx' | 'safetensors';
  file_path: string;
  file_size_bytes: number;
  hub_repo_id: string | null;
  tags: string[];         // parsed from JSON string
  metadata: ModelMetadata; // parsed from JSON string
  created_at: string;
  updated_at: string;
}

export interface ModelMetadata {
  format: string;
  file_size_bytes: number;
  total_parameters: number;
  architecture_type: string;
  input_shapes: any[] | null;
  output_shapes: any[] | null;
  format_specific: Record<string, any>;
  layer_summary: LayerEntry[];
}

export interface LayerEntry {
  name: string;
  shape?: number[];
  dtype?: string;
  params?: number;
  op_type?: string; // ONNX nodes
}

export async function loadModel(filePath: string, hubRepoId?: string): Promise<Model> {
  return invoke<Model>('load_model', {
    filePath,
    hubRepoId: hubRepoId ?? null,
  });
}

export async function listModels(): Promise<Model[]> {
  return invoke<Model[]>('list_models');
}

export async function deleteModel(id: string): Promise<{ deleted: boolean; id: string }> {
  return invoke('delete_model', { id });
}

export async function updateModel(
  id: string,
  displayName?: string,
  tags?: string[],
): Promise<Model> {
  return invoke<Model>('update_model', {
    id,
    displayName: displayName ?? null,
    tags: tags ? JSON.stringify(tags) : null,
  });
}

// ── Formatting utilities ──────────────────────────────────────────────────────

export function formatParams(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return `${n}`;
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`;
  if (bytes >= 1e3) return `${(bytes / 1e3).toFixed(1)} KB`;
  return `${bytes} B`;
}
