# Phase 2: Model Registry - Context

**Gathered:** 2026-02-18
**Status:** Ready for planning

<domain>
## Phase Boundary

Load and inspect vision models in multiple formats (PyTorch .pt/.pth, ONNX .onnx, SafeTensors .safetensors) from local files or HuggingFace Hub, with metadata display and a registry panel. No inference execution — that's Phase 4.

</domain>

<decisions>
## Implementation Decisions

### Registry panel layout
- Panel lives in a persistent left sidebar — always visible, like a file explorer
- Rich info at a glance: name, format, parameter count, input/output shapes, architecture type, source (local/Hub)
- File size shown per model, plus a total disk usage summary at the bottom of the registry

### Loading experience
- Local files: file dialog button + drag-and-drop onto the registry panel
- HuggingFace Hub: both in-app search (type query, see matching models) and paste URL/model ID for users who already know what they want
- Support .pt, .pth, .onnx, .safetensors file extensions

### Metadata display
- Detail view: summary stats plus an expandable layer/module tree with per-layer shapes and parameter counts
- Format-aware sections: common fields shared across all formats, plus format-specific sections (e.g., ONNX opset version, SafeTensors tensor list)
- HuggingFace-sourced models show technical metadata only — same as local files, Hub is just a source

### Model management
- Users can give models custom names and add tags (e.g., "production", "experiment-3") for organization
- Disk space: file size per model + total at bottom of registry

### Claude's Discretion
- Registry list layout (cards vs table vs hybrid)
- Model grouping/sorting strategy
- Error handling pattern for failed loads (toast vs inline)
- Download progress UI pattern
- Remove behavior (reference-only vs offer file deletion)
- HuggingFace model storage location (HF cache vs app-managed)
- Whether to show task-type compatibility hints

</decisions>

<specifics>
## Specific Ideas

No specific requirements — open to standard approaches

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 02-model-registry*
*Context gathered: 2026-02-18*
