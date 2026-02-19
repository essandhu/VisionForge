---
status: diagnosed
trigger: "tags do not persist when switching between models in the VisionForge app"
created: 2026-02-19T00:00:00Z
updated: 2026-02-19T00:00:00Z
---

## Current Focus

hypothesis: CONFIRMED - Positional parameter mismatch in Rust update_model causes tags-only UPDATE to fail silently
test: Code trace of bind order vs SQL parameter indices
expecting: n/a - root cause confirmed
next_action: Return diagnosis

## Symptoms

expected: Tags added to a model persist when switching away and back
actual: Tags disappear when switching between models
errors: None visible to user (IPC error is uncaught)
reproduction: Add tags to model, switch to different model, switch back - tags gone
started: Unknown

## Eliminated

- hypothesis: useEffect on model.id fails to reload tags from model object
  evidence: useEffect at line 214-222 of ModelDetail.tsx correctly calls setTags(model.tags ?? []) when model.id changes. This logic is correct. The problem is upstream - model.tags is stale because the DB update never succeeded.
  timestamp: 2026-02-19

- hypothesis: Frontend tag state management is incorrect
  evidence: Local state in ModelDetail correctly adds/removes tags and calls onUpdate. The optimistic update pattern is correct. The issue is that the backend call silently fails, so model objects in the models array are never updated.
  timestamp: 2026-02-19

## Evidence

- timestamp: 2026-02-19
  checked: src-tauri/src/models.rs update_model function (lines 196-244)
  found: Dynamic SQL uses hardcoded positional params ?2 for display_name and ?3 for tags, but SQLx .bind() calls are sequential. When display_name is None (skipped), only 2 binds occur (?1=id, ?2=tags_value), but SQL references tags at ?3. Mismatch causes query failure or NULL write.
  implication: This is the root cause. Tags-only updates never reach the database.

- timestamp: 2026-02-19
  checked: src/lib/models.ts updateModel (lines 53-63)
  found: Tags are JSON.stringify'd before sending to Rust. displayName uses ?? null. When called from addTag(), displayName=undefined becomes null, tags becomes JSON string.
  implication: Frontend correctly sends tags-only update. The bug is in Rust, not TypeScript.

- timestamp: 2026-02-19
  checked: src/components/ModelRegistry/ModelDetail.tsx addTag (lines 261-273)
  found: Optimistic local state update (setTags) happens before await onUpdate(). No try/catch on the await. If IPC fails, local state shows tag but it was never persisted.
  implication: Tags appear to work in the current view but are lost on model switch because models array was never updated.

- timestamp: 2026-02-19
  checked: src/hooks/useModelRegistry.ts updateModelEntry (lines 65-73)
  found: No error handling. If updateModel() throws, setModels() never executes. The models array retains stale model objects without the new tags.
  implication: When user switches back, selectedModel comes from stale models array, useEffect resets tags to empty.

## Resolution

root_cause: Positional parameter mismatch in update_model (src-tauri/src/models.rs lines 204-222). The SQL query hardcodes "display_name = ?2" and "tags = ?3", but SQLx binds parameters sequentially. When only tags are provided (display_name is None), the tags value binds to position ?2 while the SQL references it at ?3. This causes the UPDATE to either fail or write NULL for tags. The error propagates as a rejected promise but is never caught in the frontend (addTag has no try/catch), so tags appear in local state but are never persisted. On model switch, useEffect reloads from the stale model object and tags disappear.
fix:
verification:
files_changed: []
