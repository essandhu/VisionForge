import { Model } from '../../lib/models';
import { ModelCard } from './ModelCard';

interface ModelListProps {
  models: Model[];
  selectedModelId: string | null;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
}

export function ModelList({ models, selectedModelId, onSelect, onRemove }: ModelListProps) {
  return (
    <div className="flex-1 overflow-y-auto min-h-0">
      {models.map((model) => (
        <ModelCard
          key={model.id}
          model={model}
          isSelected={model.id === selectedModelId}
          onSelect={onSelect}
          onRemove={onRemove}
        />
      ))}
    </div>
  );
}
