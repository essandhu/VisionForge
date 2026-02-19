-- Models table: stores metadata for locally loaded and HuggingFace Hub models
CREATE TABLE IF NOT EXISTS models (
    id              TEXT PRIMARY KEY NOT NULL,
    project_id      TEXT,
    display_name    TEXT NOT NULL,
    source          TEXT NOT NULL CHECK (source IN ('local', 'huggingface')),
    format          TEXT NOT NULL CHECK (format IN ('pytorch-state-dict', 'pytorch-torchscript', 'onnx', 'safetensors')),
    file_path       TEXT NOT NULL,
    file_size_bytes INTEGER NOT NULL DEFAULT 0,
    hub_repo_id     TEXT,
    tags            TEXT NOT NULL DEFAULT '[]',
    metadata        TEXT NOT NULL DEFAULT '{}',
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_models_project_id ON models(project_id);
CREATE INDEX IF NOT EXISTS idx_models_format ON models(format);
CREATE INDEX IF NOT EXISTS idx_models_source ON models(source);
