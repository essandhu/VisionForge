interface AnnotationTogglesProps {
  showBboxes: boolean;
  showMasks: boolean;
  showKeypoints: boolean;
  onToggleBboxes: () => void;
  onToggleMasks: () => void;
  onToggleKeypoints: () => void;
  hasMasks: boolean;
  hasKeypoints: boolean;
}

// ── AnnotationToggles ─────────────────────────────────────────────────────────

export function AnnotationToggles({
  showBboxes,
  showMasks,
  showKeypoints,
  onToggleBboxes,
  onToggleMasks,
  onToggleKeypoints,
  hasMasks,
  hasKeypoints,
}: AnnotationTogglesProps) {
  return (
    <div className="inline-flex items-center gap-2">
      {/* Bounding boxes toggle — always shown */}
      <button
        onClick={onToggleBboxes}
        className={`h-6 px-2.5 rounded-full text-[11px] font-medium transition-colors border ${
          showBboxes
            ? 'bg-blue-500/20 text-blue-400 border-blue-500/50'
            : 'bg-gray-800 text-gray-500 border-gray-700 hover:text-gray-300'
        }`}
        title="Toggle bounding boxes"
      >
        Boxes
      </button>

      {/* Masks toggle — only shown when dataset has segmentation */}
      {hasMasks && (
        <button
          onClick={onToggleMasks}
          className={`h-6 px-2.5 rounded-full text-[11px] font-medium transition-colors border ${
            showMasks
              ? 'bg-green-500/20 text-green-400 border-green-500/50'
              : 'bg-gray-800 text-gray-500 border-gray-700 hover:text-gray-300'
          }`}
          title="Toggle segmentation masks"
        >
          Masks
        </button>
      )}

      {/* Keypoints toggle — only shown when dataset has keypoints */}
      {hasKeypoints && (
        <button
          onClick={onToggleKeypoints}
          className={`h-6 px-2.5 rounded-full text-[11px] font-medium transition-colors border ${
            showKeypoints
              ? 'bg-orange-500/20 text-orange-400 border-orange-500/50'
              : 'bg-gray-800 text-gray-500 border-gray-700 hover:text-gray-300'
          }`}
          title="Toggle keypoints"
        >
          Keypoints
        </button>
      )}
    </div>
  );
}
