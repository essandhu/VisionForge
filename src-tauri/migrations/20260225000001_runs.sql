CREATE TABLE IF NOT EXISTS runs (
    id              TEXT PRIMARY KEY NOT NULL,
    display_name    TEXT NOT NULL,
    model_id        TEXT NOT NULL REFERENCES models(id),
    dataset_id      TEXT NOT NULL REFERENCES datasets(id),
    status          TEXT NOT NULL CHECK (status IN ('running', 'complete', 'cancelled', 'error'))
                    DEFAULT 'running',
    task_type       TEXT NOT NULL CHECK (task_type IN ('classification', 'detection')),
    batch_size      INTEGER NOT NULL DEFAULT 16,
    device          TEXT NOT NULL DEFAULT 'cpu',
    progress        REAL NOT NULL DEFAULT 0.0,
    batches_done    INTEGER NOT NULL DEFAULT 0,
    total_batches   INTEGER NOT NULL DEFAULT 0,
    metrics         TEXT NOT NULL DEFAULT '{}',
    per_class       TEXT NOT NULL DEFAULT '[]',
    confusion_matrix TEXT NOT NULL DEFAULT '[]',
    predictions     TEXT NOT NULL DEFAULT '[]',
    started_at      TEXT NOT NULL DEFAULT (datetime('now')),
    completed_at    TEXT,
    duration_secs   REAL
);
CREATE INDEX IF NOT EXISTS idx_runs_model_id ON runs(model_id);
CREATE INDEX IF NOT EXISTS idx_runs_dataset_id ON runs(dataset_id);
CREATE INDEX IF NOT EXISTS idx_runs_status ON runs(status);
