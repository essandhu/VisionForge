import { invoke } from '@tauri-apps/api/core';

// Dataset record shape matching the SQLite datasets table
export interface Dataset {
  id: string;
  display_name: string;
  source: 'local' | 'huggingface';
  format: 'coco' | 'voc' | 'imagenet' | 'huggingface' | 'unknown';
  root_path: string;
  sample_count: number;
  class_names: string[];
  metadata: Record<string, unknown>;
  hub_repo_id: string | null;
  created_at: string;
  updated_at: string;
}

export async function loadDataset(rootPath: string, hubRepoId?: string): Promise<Dataset> {
  return invoke<Dataset>('load_dataset', {
    rootPath,
    hubRepoId: hubRepoId ?? null,
  });
}

export async function listDatasets(): Promise<Dataset[]> {
  return invoke<Dataset[]>('list_datasets');
}

export async function deleteDataset(id: string): Promise<{ deleted: boolean; id: string }> {
  return invoke('delete_dataset', { id });
}

// ── Formatting utilities ──────────────────────────────────────────────────────

export function formatDatasetFormat(format: string): string {
  switch (format) {
    case 'coco':
      return 'COCO';
    case 'voc':
      return 'VOC';
    case 'imagenet':
      return 'ImageNet';
    case 'huggingface':
      return 'HuggingFace';
    default:
      return 'Unknown';
  }
}

// Badge color classes: COCO=purple, VOC=teal, ImageNet=amber (different from model colors)
export function formatBadgeColor(format: string): string {
  switch (format) {
    case 'coco':
      return 'bg-purple-500/20 text-purple-400 border border-purple-500/40';
    case 'voc':
      return 'bg-teal-500/20 text-teal-400 border border-teal-500/40';
    case 'imagenet':
      return 'bg-amber-500/20 text-amber-400 border border-amber-500/40';
    case 'huggingface':
      return 'bg-yellow-500/20 text-yellow-400 border border-yellow-500/40';
    default:
      return 'bg-gray-500/20 text-gray-400 border border-gray-500/40';
  }
}
