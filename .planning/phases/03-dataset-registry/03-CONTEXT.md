# Phase 3: Dataset Registry - Context

**Gathered:** 2026-02-19
**Status:** Ready for planning

<domain>
## Phase Boundary

Load COCO, VOC, ImageNet, and HuggingFace Datasets with browse-before-run preview. Users can load a dataset from the filesystem or HuggingFace, see it listed in the registry with metadata, and browse sample images with ground truth annotation overlays. Creating, editing, or augmenting datasets is out of scope.

</domain>

<decisions>
## Implementation Decisions

### Browse & preview layout
- Thumbnail grid layout for browsing dataset samples (uniform grid, not list/table)
- Annotation overlays shown on thumbnails by default — user can toggle off
- Click-to-inspect behavior: Claude's discretion on expanded detail vs lightbox
- Class filtering approach: Claude's discretion on chips vs sidebar

### Dataset registry panel
- Loading method: folder picker + drag-drop (matching model registry pattern)
- Panel placement, card info density, and stats dashboard scope: Claude's discretion based on existing app patterns and what works best for dataset metadata

### Annotation rendering
- Segmentation masks rendered as semi-transparent fill (~30% opacity) over segmented regions
- Per-type annotation toggles: independently show/hide bounding boxes, segmentation masks, and keypoints
- Bounding box colors and label display: Claude's discretion

### HuggingFace Datasets flow
- Auto-detect annotation format (COCO/VOC/ImageNet) from dataset structure, show detected format for user confirmation
- Search UX, download scope (splits/subsets), and progress display: Claude's discretion based on existing HF Hub model patterns

### Claude's Discretion
- Dataset registry panel placement (tabbed sidebar vs separate panel)
- Dataset card info density (minimal vs class breakdown)
- Stats dashboard depth (full charts vs minimal counts)
- Class filtering pattern (chips/dropdown vs sidebar list)
- Click-to-inspect interaction (detail panel vs lightbox)
- Bounding box coloring strategy (per-class vs single color)
- Bounding box label display (always vs hover)
- HF Datasets search UX pattern
- HF Datasets download scope strategy (full vs splits vs subset)
- Download progress granularity (overall vs per-file)

</decisions>

<specifics>
## Specific Ideas

- Drag-drop loading should match the model registry experience for consistency
- Annotation overlays on by default so users immediately see what's in the dataset without extra clicks
- Per-type annotation toggles give power users control without overwhelming the default view

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 03-dataset-registry*
*Context gathered: 2026-02-19*
