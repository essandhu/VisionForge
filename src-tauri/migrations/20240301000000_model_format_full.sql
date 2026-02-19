-- Allow 'pytorch-full-model' format for checkpoints loaded via stub unpickler
-- (e.g. YOLOv5 .pt files that pickle the full nn.Module).
--
-- SQLite does not support ALTER TABLE ... ALTER COLUMN, so we recreate the table.

CREATE TABLE models_new (
    id              TEXT PRIMARY KEY NOT NULL,
    project_id      TEXT,
    display_name    TEXT NOT NULL,
    source          TEXT NOT NULL CHECK (source IN ('local', 'huggingface')),
    format          TEXT NOT NULL CHECK (format IN ('pytorch-state-dict', 'pytorch-torchscript', 'pytorch-full-model', 'onnx', 'safetensors')),
    file_path       TEXT NOT NULL,
    file_size_bytes INTEGER NOT NULL DEFAULT 0,
    hub_repo_id     TEXT,
    tags            TEXT NOT NULL DEFAULT '[]',
    metadata        TEXT NOT NULL DEFAULT '{}',
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO models_new SELECT * FROM models;
DROP TABLE models;
ALTER TABLE models_new RENAME TO models;

CREATE INDEX IF NOT EXISTS idx_models_project_id ON models(project_id);
CREATE INDEX IF NOT EXISTS idx_models_format ON models(format);
CREATE INDEX IF NOT EXISTS idx_models_source ON models(source);
