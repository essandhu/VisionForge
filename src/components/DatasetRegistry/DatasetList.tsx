import { Dataset } from '../../lib/datasets';
import { DatasetCard } from './DatasetCard';

interface DatasetListProps {
  datasets: Dataset[];
  selectedDatasetId: string | null;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
}

export function DatasetList({ datasets, selectedDatasetId, onSelect, onRemove }: DatasetListProps) {
  return (
    <div className="flex-1 overflow-y-auto min-h-0">
      {datasets.map((dataset) => (
        <DatasetCard
          key={dataset.id}
          dataset={dataset}
          isSelected={dataset.id === selectedDatasetId}
          onSelect={onSelect}
          onRemove={onRemove}
        />
      ))}
    </div>
  );
}
