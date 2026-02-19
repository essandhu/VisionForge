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

/// Convert a file path into a human-readable display name.
/// Strips the extension, replaces underscores/hyphens with spaces, title-cases.
fn derive_display_name(file_path: &str) -> String {
    let path = std::path::Path::new(file_path);
    let stem = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Unnamed Model");

    stem.replace('_', " ")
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

/// Load a model file: call the sidecar inspect endpoint, persist to SQLite,
/// and return the full model record as JSON.
///
/// When `hub_repo_id` is provided, the model record is stored with
/// source="huggingface" and the repo ID for traceability.
#[tauri::command]
pub async fn load_model(
    file_path: String,
    hub_repo_id: Option<String>,
    state: State<'_, DbPool>,
) -> Result<Value, String> {
    let pool = &state.0;

    // ── Call sidecar inspect endpoint ──────────────────────────────────────
    let client = reqwest::Client::new();
    let sidecar_resp = client
        .post("http://127.0.0.1:8765/models/inspect")
        .json(&json!({ "file_path": file_path }))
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

    let file_size_bytes = metadata
        .get("file_size_bytes")
        .and_then(|v| v.as_i64())
        .unwrap_or(0);

    // ── Build model record ─────────────────────────────────────────────────
    let id = generate_id();
    let display_name = derive_display_name(&file_path);
    let metadata_json = metadata.to_string();
    let source = if hub_repo_id.is_some() { "huggingface" } else { "local" };

    // ── Persist to SQLite ──────────────────────────────────────────────────
    sqlx::query(
        r#"
        INSERT INTO models (id, display_name, source, format, file_path, file_size_bytes, hub_repo_id, tags, metadata)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, '[]', ?8)
        "#,
    )
    .bind(&id)
    .bind(&display_name)
    .bind(source)
    .bind(&format)
    .bind(&file_path)
    .bind(file_size_bytes)
    .bind(&hub_repo_id)
    .bind(&metadata_json)
    .execute(pool)
    .await
    .map_err(|e| format!("Failed to insert model into database: {e}"))?;

    // ── Return the full record ─────────────────────────────────────────────
    Ok(json!({
        "id": id,
        "project_id": null,
        "display_name": display_name,
        "source": source,
        "format": format,
        "file_path": file_path,
        "file_size_bytes": file_size_bytes,
        "hub_repo_id": hub_repo_id,
        "tags": [],
        "metadata": metadata,
        "created_at": chrono_now(),
        "updated_at": chrono_now(),
    }))
}

/// Return all models from the database, ordered by creation date (newest first).
#[tauri::command]
pub async fn list_models(state: State<'_, DbPool>) -> Result<Value, String> {
    let pool = &state.0;

    let rows = sqlx::query_as::<_, ModelRow>(
        r#"
        SELECT id, project_id, display_name, source, format, file_path,
               file_size_bytes, hub_repo_id, tags, metadata, created_at, updated_at
        FROM models
        ORDER BY created_at DESC
        "#,
    )
    .fetch_all(pool)
    .await
    .map_err(|e| format!("Failed to list models: {e}"))?;

    let models: Vec<Value> = rows.into_iter().map(model_row_to_json).collect();
    Ok(Value::Array(models))
}

/// Delete a model by ID. Returns `{"deleted": true, "id": "<id>"}`.
#[tauri::command]
pub async fn delete_model(id: String, state: State<'_, DbPool>) -> Result<Value, String> {
    let pool = &state.0;

    sqlx::query("DELETE FROM models WHERE id = ?1")
        .bind(&id)
        .execute(pool)
        .await
        .map_err(|e| format!("Failed to delete model: {e}"))?;

    Ok(json!({ "deleted": true, "id": id }))
}

/// Update a model's display_name and/or tags. Returns the updated record.
#[tauri::command]
pub async fn update_model(
    id: String,
    display_name: Option<String>,
    tags: Option<String>,
    state: State<'_, DbPool>,
) -> Result<Value, String> {
    let pool = &state.0;

    // Build SET clause with dynamic bind positions.
    // ?1 is reserved for the id in the WHERE clause; each optional field
    // gets the next sequential bind index so the .bind() calls below match.
    let mut set_parts: Vec<String> = vec!["updated_at = datetime('now')".to_string()];
    let mut bind_idx = 2u32; // ?1 is already used for id in WHERE clause

    if display_name.is_some() {
        set_parts.push(format!("display_name = ?{bind_idx}"));
        bind_idx += 1;
    }
    if tags.is_some() {
        set_parts.push(format!("tags = ?{bind_idx}"));
        bind_idx += 1;
    }
    let _ = bind_idx; // suppress unused-variable warning after last increment

    let set_clause = set_parts.join(", ");
    let query_str = format!("UPDATE models SET {set_clause} WHERE id = ?1");

    let mut q = sqlx::query(&query_str).bind(&id);
    if let Some(ref name) = display_name {
        q = q.bind(name);
    }
    if let Some(ref t) = tags {
        q = q.bind(t);
    }

    q.execute(pool)
        .await
        .map_err(|e| format!("Failed to update model: {e}"))?;

    // Fetch the updated record
    let row = sqlx::query_as::<_, ModelRow>(
        r#"
        SELECT id, project_id, display_name, source, format, file_path,
               file_size_bytes, hub_repo_id, tags, metadata, created_at, updated_at
        FROM models
        WHERE id = ?1
        "#,
    )
    .bind(&id)
    .fetch_optional(pool)
    .await
    .map_err(|e| format!("Failed to fetch updated model: {e}"))?
    .ok_or_else(|| format!("Model not found after update: {id}"))?;

    Ok(model_row_to_json(row))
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

    // Convert unix timestamp to a rough ISO datetime string
    // (SQLite's datetime('now') is more accurate — this is only used for the
    //  in-memory return value; the DB stores the authoritative timestamp)
    let days = secs / 86400;
    let time_of_day = secs % 86400;
    let hours = time_of_day / 3600;
    let minutes = (time_of_day % 3600) / 60;
    let seconds = time_of_day % 60;

    // Epoch is 1970-01-01; compute year/month/day from days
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

/// SQLx row type for the models table.
#[derive(sqlx::FromRow)]
struct ModelRow {
    id: String,
    project_id: Option<String>,
    display_name: String,
    source: String,
    format: String,
    file_path: String,
    file_size_bytes: i64,
    hub_repo_id: Option<String>,
    tags: String,
    metadata: String,
    created_at: String,
    updated_at: String,
}

/// Convert a ModelRow to a JSON Value, parsing metadata and tags back to JSON.
fn model_row_to_json(row: ModelRow) -> Value {
    let metadata: Value = serde_json::from_str(&row.metadata).unwrap_or(Value::Object(Default::default()));
    let tags: Value = serde_json::from_str(&row.tags).unwrap_or(Value::Array(vec![]));

    json!({
        "id": row.id,
        "project_id": row.project_id,
        "display_name": row.display_name,
        "source": row.source,
        "format": row.format,
        "file_path": row.file_path,
        "file_size_bytes": row.file_size_bytes,
        "hub_repo_id": row.hub_repo_id,
        "tags": tags,
        "metadata": metadata,
        "created_at": row.created_at,
        "updated_at": row.updated_at,
    })
}
