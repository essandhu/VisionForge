import { useState, useEffect, useMemo } from 'react';
import { sidecarGet, SIDECAR_URL } from '../../lib/sidecar';
import { ThumbnailCanvas, Annotation } from './ThumbnailCanvas';
import { AnnotationToggles } from './AnnotationToggles';

// ── Per-class color palette ───────────────────────────────────────────────────

const COLOR_PALETTE = [
  '#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6',
  '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899', '#f43f5e',
  '#84cc16', '#10b981', '#0ea5e9', '#6366f1', '#a855f7',
  '#d946ef', '#fb923c', '#facc15', '#4ade80', '#2dd4bf',
];

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function colorForClass(className: string): string {
  return COLOR_PALETTE[hashString(className) % COLOR_PALETTE.length];
}

// ── API response types ────────────────────────────────────────────────────────

interface SampleAnnotation {
  id: number;
  class_name: string;
  class_id: number;
  bbox_xywh: [number, number, number, number] | null;
  polygon: number[][] | null;
  keypoints: Array<{ x: number; y: number; v: number }> | null;
  segmentation_type: 'polygon' | 'rle' | null;
}

interface Sample {
  index: number;
  file_name: string;
  width: number;
  height: number;
  annotations: SampleAnnotation[];
}

interface SamplesResponse {
  samples: Sample[];
  total: number;
  offset: number;
  limit: number;
}

// ── Skeleton cell ─────────────────────────────────────────────────────────────

function SkeletonCell() {
  return (
    <div className="relative aspect-square bg-gray-800 rounded-lg animate-pulse" />
  );
}

// ── Thumbnail cell ────────────────────────────────────────────────────────────

interface ThumbnailCellProps {
  datasetId: string;
  sample: Sample;
  colorMap: Map<string, string>;
  showBboxes: boolean;
  showMasks: boolean;
  showKeypoints: boolean;
  thumbnailSize: number;
}

function ThumbnailCell({
  datasetId,
  sample,
  colorMap,
  showBboxes,
  showMasks,
  showKeypoints,
  thumbnailSize,
}: ThumbnailCellProps) {
  const annotations: Annotation[] = sample.annotations.map((ann) => ({
    ...ann,
    color: colorMap.get(ann.class_name) ?? '#ffffff',
  }));

  const imgUrl = `${SIDECAR_URL}/datasets/${datasetId}/samples/${sample.index}/thumbnail?size=${thumbnailSize}`;

  return (
    <div className="relative aspect-square overflow-hidden rounded-lg bg-gray-800">
      <img
        src={imgUrl}
        loading="lazy"
        alt={sample.file_name}
        className="w-full h-full object-cover rounded-lg"
        onError={(e) => {
          (e.target as HTMLImageElement).style.display = 'none';
        }}
      />
      <ThumbnailCanvas
        annotations={annotations}
        imageWidth={sample.width || thumbnailSize}
        imageHeight={sample.height || thumbnailSize}
        canvasWidth={thumbnailSize}
        canvasHeight={thumbnailSize}
        showBboxes={showBboxes}
        showMasks={showMasks}
        showKeypoints={showKeypoints}
      />
    </div>
  );
}

// ── Props ─────────────────────────────────────────────────────────────────────

interface DatasetBrowserProps {
  datasetId: string;
  sampleCount: number;
  classNames: string[];
  metadata: Record<string, unknown>;
}

// ── DatasetBrowser ────────────────────────────────────────────────────────────

const PAGE_SIZE = 50;
const THUMBNAIL_SIZE = 224;
const MAX_VISIBLE_CLASSES = 30;

export function DatasetBrowser({
  datasetId,
  sampleCount,
  classNames,
  metadata,
}: DatasetBrowserProps) {
  const [samples, setSamples] = useState<Sample[]>([]);
  const [total, setTotal] = useState(sampleCount);
  const [page, setPage] = useState(0);
  const [selectedClasses, setSelectedClasses] = useState<Set<string>>(new Set());
  const [showBboxes, setShowBboxes] = useState(true);
  const [showMasks, setShowMasks] = useState(true);
  const [showKeypoints, setShowKeypoints] = useState(true);
  const [loadingSamples, setLoadingSamples] = useState(false);
  const [showAllClasses, setShowAllClasses] = useState(false);

  const hasMasks = !!(metadata.has_segmentation);
  const hasKeypoints = !!(metadata.has_keypoints);

  // Deterministic color map — computed once per dataset class list
  const colorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const cls of classNames) {
      map.set(cls, colorForClass(cls));
    }
    return map;
  }, [classNames]);

  // Reset page when dataset changes
  useEffect(() => {
    setPage(0);
    setSelectedClasses(new Set());
    setSamples([]);
    setTotal(sampleCount);
  }, [datasetId, sampleCount]);

  // Fetch samples from sidecar
  useEffect(() => {
    let cancelled = false;
    setLoadingSamples(true);

    const offset = page * PAGE_SIZE;
    let path = `/datasets/${datasetId}/samples?offset=${offset}&limit=${PAGE_SIZE}`;
    if (selectedClasses.size > 0) {
      path += `&class_filter=${[...selectedClasses].join(',')}`;
    }

    sidecarGet<SamplesResponse>(path)
      .then((data) => {
        if (!cancelled) {
          setSamples(data.samples);
          setTotal(data.total);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          console.warn('DatasetBrowser: failed to fetch samples', err);
          setSamples([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSamples(false);
      });

    return () => { cancelled = true; };
  }, [datasetId, page, selectedClasses]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function toggleClass(cls: string) {
    setSelectedClasses((prev) => {
      const next = new Set(prev);
      if (next.has(cls)) {
        next.delete(cls);
      } else {
        next.add(cls);
      }
      return next;
    });
    setPage(0); // reset to page 0 when filter changes
  }

  const visibleClasses = showAllClasses ? classNames : classNames.slice(0, MAX_VISIBLE_CLASSES);
  const hasHiddenClasses = classNames.length > MAX_VISIBLE_CLASSES;

  return (
    <div className="space-y-4">

      {/* ── Annotation toggles ────────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
          Samples
        </h3>
        <AnnotationToggles
          showBboxes={showBboxes}
          showMasks={showMasks}
          showKeypoints={showKeypoints}
          onToggleBboxes={() => setShowBboxes((v) => !v)}
          onToggleMasks={() => setShowMasks((v) => !v)}
          onToggleKeypoints={() => setShowKeypoints((v) => !v)}
          hasMasks={hasMasks}
          hasKeypoints={hasKeypoints}
        />
      </div>

      {/* ── Class chip strip ─────────────────────────────────────────────── */}
      {classNames.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {visibleClasses.map((cls) => {
            const isActive = selectedClasses.has(cls);
            const color = colorMap.get(cls) ?? '#6b7280';
            return (
              <button
                key={cls}
                onClick={() => toggleClass(cls)}
                className={`h-6 px-2.5 rounded-full text-[11px] font-medium transition-colors border ${
                  isActive
                    ? 'text-white border-transparent'
                    : 'bg-gray-800 text-gray-400 border-gray-700 hover:text-gray-200'
                }`}
                style={isActive ? { backgroundColor: color, borderColor: color } : undefined}
                title={cls}
              >
                {cls}
              </button>
            );
          })}
          {hasHiddenClasses && !showAllClasses && (
            <button
              onClick={() => setShowAllClasses(true)}
              className="h-6 px-2.5 rounded-full text-[11px] font-medium bg-gray-800 text-gray-500 border border-gray-700 hover:text-gray-300 transition-colors"
            >
              +{classNames.length - MAX_VISIBLE_CLASSES} more
            </button>
          )}
          {showAllClasses && hasHiddenClasses && (
            <button
              onClick={() => setShowAllClasses(false)}
              className="h-6 px-2.5 rounded-full text-[11px] font-medium bg-gray-800 text-gray-500 border border-gray-700 hover:text-gray-300 transition-colors"
            >
              Show less
            </button>
          )}
          {selectedClasses.size > 0 && (
            <button
              onClick={() => { setSelectedClasses(new Set()); setPage(0); }}
              className="h-6 px-2.5 rounded-full text-[11px] font-medium bg-gray-700 text-gray-300 border border-gray-600 hover:bg-gray-600 transition-colors"
            >
              Clear filter
            </button>
          )}
        </div>
      )}

      {/* ── Thumbnail grid ────────────────────────────────────────────────── */}
      {loadingSamples ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
          {Array.from({ length: PAGE_SIZE }).map((_, i) => (
            <SkeletonCell key={i} />
          ))}
        </div>
      ) : samples.length === 0 ? (
        <div className="flex items-center justify-center py-16 text-gray-500 text-sm">
          No samples found{selectedClasses.size > 0 ? ' for the selected classes' : ''}.
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
          {samples.map((sample) => (
            <ThumbnailCell
              key={sample.index}
              datasetId={datasetId}
              sample={sample}
              colorMap={colorMap}
              showBboxes={showBboxes}
              showMasks={showMasks}
              showKeypoints={showKeypoints}
              thumbnailSize={THUMBNAIL_SIZE}
            />
          ))}
        </div>
      )}

      {/* ── Pagination ────────────────────────────────────────────────────── */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-4 pt-2">
          <button
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            disabled={page === 0}
            className="px-3 py-1.5 text-xs rounded-lg bg-gray-800 border border-gray-700 text-gray-300 hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            Prev
          </button>
          <span className="text-xs text-gray-400">
            Page {page + 1} of {totalPages}
            {total !== sampleCount && (
              <span className="ml-1 text-gray-600">({total.toLocaleString()} matching)</span>
            )}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            disabled={page >= totalPages - 1}
            className="px-3 py-1.5 text-xs rounded-lg bg-gray-800 border border-gray-700 text-gray-300 hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
