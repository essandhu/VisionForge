import { Model, formatBytes } from '../../lib/models';

interface DiskUsageSummaryProps {
  models: Model[];
}

export function DiskUsageSummary({ models }: DiskUsageSummaryProps) {
  const totalBytes = models.reduce((sum, m) => sum + (m.file_size_bytes ?? 0), 0);
  const count = models.length;

  return (
    <div className="border-t border-gray-800 bg-gray-950/80 backdrop-blur-sm px-3 py-2">
      <span className="text-xs text-gray-400">
        {count === 0
          ? 'No models loaded'
          : `${count} model${count === 1 ? '' : 's'} — ${formatBytes(totalBytes)}`}
      </span>
    </div>
  );
}
