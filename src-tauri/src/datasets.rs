use serde_json::{json, Value};
use tauri::State;

use crate::db::DbPool;

// ---------------------------------------------------------------------------
// ID generation
// ---------------------------------------------------------------------------

/// Generate a unique ID string using system time + a pseudo-random component.
/// Uses std::collections::hash_map::DefaultHasher to add entropy without
/// adding the `uuid` crate as a dependency.
fn generate_id() -> String {
    use std::collections::hash_map::DefaultHasher;
    use std::hash::{Hash, Hasher};
    use std::time::{SystemTime, UNIX_EPOCH};

    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .subsec_nanos();

    let thread_id = std::thread::current().id();
    let mut hasher = DefaultHasher::new();
    thread_id.hash(&mut hasher);
    let thread_hash = hasher.finish();

    let epoch_micros = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_micros();

    format!("{:016x}{:08x}{:08x}", epoch_micros, nanos, thread_hash as u32)
}

// ---------------------------------------------------------------------------
// Display name derivation
// ---------------------------------------------------------------------------

/// Convert a directory path into a human-readable display name.
/// Extracts the last path component, replaces underscores/hyphens with spaces,
/// title-cases each word. E.g. "/path/to/coco-2017" -> "Coco 2017".
fn derive_display_name(root_path: &str) -> String {
    let path = std::path::Path::new(root_path);
    let name = path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("Unnamed Dataset");

    name.replace('_', " ")
        .replace('-', " ")
        .split_whitespace()
        .map(|word| {
            let mut chars = word.chars();
            match chars.next() {
                None => String::new(),
                Some(first) => {
                    first.to_uppercase().collect::<String>() + chars.as_str()
                }
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

// ---------------------------------------------------------------------------
// Tauri commands
// ---------------------------------------------------------------------------

/// Load a dataset: call the sidecar inspect endpoint, persist to SQLite,
/// and return the full dataset record as JSON.
///
/// When `hub_repo_id` is provided, the record is stored with
/// source="huggingface" and the repo ID for traceability.
#[tauri::command]
pub async fn load_dataset(
    root_path: String,
    hub_repo_id: Option<String>,
    state: State<'_, DbPool>,
) -> Result<Value, String> {
    let pool = &state.0;

    // ── Call sidecar inspect endpoint ──────────────────────────────────────
    let client = reqwest::Client::new();
    let sidecar_resp = client
        .post("http://127.0.0.1:8765/datasets/inspect")
        .json(&json!({ "root_path": root_path }))
        .send()
        .await
        .map_err(|e| format!("Failed to reach sidecar: {e}"))?;

    if !sidecar_resp.status().is_success() {
        let status = sidecar_resp.status();
        let body = sidecar_resp
            .text()
            .await
            .unwrap_or_else(|_| "unknown error".to_string());
        return Err(format!("Sidecar inspect failed ({status}): {body}"));
    }

    let metadata: Value = sidecar_resp
        .json()
        .await
        .map_err(|e| format!("Failed to parse sidecar response: {e}"))?;

    // ── Extract fields from metadata ───────────────────────────────────────
    let format = metadata
        .get("format")
        .and_then(|v| v.as_str())
        .unwrap_or("unknown")
        .to_string();

    let sample_count = metadata
        .get("sample_count")
        .and_then(|v| v.as_i64())
        .unwrap_or(0);

    // class_names is a JSON array — serialize back to string for storage
    let class_names_json = metadata
        .get("class_names")
        .cloned()
        .unwrap_or(Value::Array(vec![]));
    let class_names_str = class_names_json.to_string();

    // ── Build dataset record ────────────────────────────────────────────────
    // Use the sidecar's own dataset_id (UUID) as the SQLite record ID so that
    // when the frontend calls GET /datasets/{id}/samples the sidecar cache
    // lookup succeeds. Falls back to generate_id() defensively, but in
    // practice the sidecar always returns dataset_id.
    let id = metadata
        .get("dataset_id")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .unwrap_or_else(generate_id);
    let display_name = derive_display_name(&root_path);
    let metadata_json = metadata.to_string();
    let source = if hub_repo_id.is_some() { "huggingface" } else { "local" };

    // ── Persist to SQLite ──────────────────────────────────────────────────
    sqlx::query(
        r#"
        INSERT OR REPLACE INTO datasets
            (id, display_name, source, format, root_path, sample_count, class_names, hub_repo_id, metadata)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
        "#,
    )
    .bind(&id)
    .bind(&display_name)
    .bind(source)
    .bind(&format)
    .bind(&root_path)
    .bind(sample_count)
    .bind(&class_names_str)
    .bind(&hub_repo_id)
    .bind(&metadata_json)
    .execute(pool)
    .await
    .map_err(|e| format!("Failed to insert dataset into database: {e}"))?;

    // ── Return the full record ─────────────────────────────────────────────
    Ok(json!({
        "id": id,
        "display_name": display_name,
        "source": source,
        "format": format,
        "root_path": root_path,
        "sample_count": sample_count,
        "class_names": class_names_json,
        "hub_repo_id": hub_repo_id,
        "metadata": metadata,
        "created_at": chrono_now(),
        "updated_at": chrono_now(),
    }))
}

/// Return all datasets from the database, ordered by creation date (newest first).
#[tauri::command]
pub async fn list_datasets(state: State<'_, DbPool>) -> Result<Value, String> {
    let pool = &state.0;

    let rows = sqlx::query_as::<_, DatasetRow>(
        r#"
        SELECT id, display_name, source, format, root_path, sample_count,
               class_names, metadata, hub_repo_id, created_at, updated_at
        FROM datasets
        ORDER BY created_at DESC
        "#,
    )
    .fetch_all(pool)
    .await
    .map_err(|e| format!("Failed to list datasets: {e}"))?;

    let datasets: Vec<Value> = rows.into_iter().map(dataset_row_to_json).collect();
    Ok(Value::Array(datasets))
}

/// Delete a dataset by ID. Returns `{"deleted": true, "id": "<id>"}`.
#[tauri::command]
pub async fn delete_dataset(id: String, state: State<'_, DbPool>) -> Result<Value, String> {
    let pool = &state.0;

    sqlx::query("DELETE FROM datasets WHERE id = ?1")
        .bind(&id)
        .execute(pool)
        .await
        .map_err(|e| format!("Failed to delete dataset: {e}"))?;

    Ok(json!({ "deleted": true, "id": id }))
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/// Minimal timestamp helper — returns UTC time as ISO-8601 string.
/// Avoids adding the `chrono` crate by using std::time.
fn chrono_now() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();

    let days = secs / 86400;
    let time_of_day = secs % 86400;
    let hours = time_of_day / 3600;
    let minutes = (time_of_day % 3600) / 60;
    let seconds = time_of_day % 60;

    let (year, month, day) = days_to_ymd(days);

    format!("{:04}-{:02}-{:02}T{:02}:{:02}:{:02}Z", year, month, day, hours, minutes, seconds)
}

/// Convert days-since-unix-epoch to (year, month, day).
fn days_to_ymd(mut days: u64) -> (u64, u64, u64) {
    let mut year = 1970u64;
    loop {
        let leap = is_leap(year);
        let days_in_year = if leap { 366 } else { 365 };
        if days < days_in_year {
            break;
        }
        days -= days_in_year;
        year += 1;
    }
    let leap = is_leap(year);
    let month_days: [u64; 12] = [31, if leap { 29 } else { 28 }, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    let mut month = 1u64;
    for &md in &month_days {
        if days < md {
            break;
        }
        days -= md;
        month += 1;
    }
    (year, month, days + 1)
}

fn is_leap(year: u64) -> bool {
    (year % 4 == 0 && year % 100 != 0) || (year % 400 == 0)
}

/// SQLx row type for the datasets table.
#[derive(sqlx::FromRow)]
struct DatasetRow {
    id: String,
    display_name: String,
    source: String,
    format: String,
    root_path: String,
    sample_count: i64,
    class_names: String,
    metadata: String,
    hub_repo_id: Option<String>,
    created_at: String,
    updated_at: String,
}

/// Convert a DatasetRow to a JSON Value, parsing class_names and metadata
/// back to JSON values.
fn dataset_row_to_json(row: DatasetRow) -> Value {
    let metadata: Value = serde_json::from_str(&row.metadata)
        .unwrap_or(Value::Object(Default::default()));
    let class_names: Value = serde_json::from_str(&row.class_names)
        .unwrap_or(Value::Array(vec![]));

    json!({
        "id": row.id,
        "display_name": row.display_name,
        "source": row.source,
        "format": row.format,
        "root_path": row.root_path,
        "sample_count": row.sample_count,
        "class_names": class_names,
        "hub_repo_id": row.hub_repo_id,
        "metadata": metadata,
        "created_at": row.created_at,
        "updated_at": row.updated_at,
    })
}
