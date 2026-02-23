-- Datasets table: stores metadata for locally loaded and HuggingFace Hub datasets
CREATE TABLE IF NOT EXISTS datasets (
    id              TEXT PRIMARY KEY NOT NULL,
    display_name    TEXT NOT NULL,
    source          TEXT NOT NULL CHECK (source IN ('local', 'huggingface')),
    format          TEXT NOT NULL CHECK (format IN ('coco', 'voc', 'imagenet', 'huggingface', 'unknown')),
    root_path       TEXT NOT NULL,
    sample_count    INTEGER NOT NULL DEFAULT 0,
    class_names     TEXT NOT NULL DEFAULT '[]',
    metadata        TEXT NOT NULL DEFAULT '{}',
    hub_repo_id     TEXT,
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_datasets_format ON datasets(format);
CREATE INDEX IF NOT EXISTS idx_datasets_source ON datasets(source);
CREATE UNIQUE INDEX IF NOT EXISTS idx_datasets_root_path ON datasets(root_path);
