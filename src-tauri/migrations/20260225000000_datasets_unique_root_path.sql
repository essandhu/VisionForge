-- Remove duplicate root_path rows (keep the most recently updated one)
DELETE FROM datasets
WHERE rowid NOT IN (
    SELECT MAX(rowid) FROM datasets GROUP BY root_path
);

-- Defense-in-depth: prevent duplicate dataset rows for the same root_path
CREATE UNIQUE INDEX IF NOT EXISTS idx_datasets_root_path ON datasets(root_path);
