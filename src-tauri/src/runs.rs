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
// Timestamp helper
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

// ---------------------------------------------------------------------------
// SQLx row type
// ---------------------------------------------------------------------------

/// SQLx row type for the runs table.
#[derive(sqlx::FromRow)]
struct RunRow {
    id: String,
    display_name: String,
    model_id: String,
    dataset_id: String,
    status: String,
    task_type: String,
    batch_size: i64,
    device: String,
    progress: f64,
    batches_done: i64,
    total_batches: i64,
    metrics: String,
    per_class: String,
    confusion_matrix: String,
    predictions: String,
    started_at: String,
    completed_at: Option<String>,
    duration_secs: Option<f64>,
}

/// Convert a RunRow to a JSON Value, parsing JSON string columns back to Values.
fn run_row_to_json(row: RunRow) -> Value {
    let metrics: Value = serde_json::from_str(&row.metrics)
        .unwrap_or(Value::Object(Default::default()));
    let per_class: Value = serde_json::from_str(&row.per_class)
        .unwrap_or(Value::Array(vec![]));
    let confusion_matrix: Value = serde_json::from_str(&row.confusion_matrix)
        .unwrap_or(Value::Array(vec![]));
    let predictions: Value = serde_json::from_str(&row.predictions)
        .unwrap_or(Value::Array(vec![]));

    json!({
        "id": row.id,
        "display_name": row.display_name,
        "model_id": row.model_id,
        "dataset_id": row.dataset_id,
        "status": row.status,
        "task_type": row.task_type,
        "batch_size": row.batch_size,
        "device": row.device,
        "progress": row.progress,
        "batches_done": row.batches_done,
        "total_batches": row.total_batches,
        "metrics": metrics,
        "per_class": per_class,
        "confusion_matrix": confusion_matrix,
        "predictions": predictions,
        "started_at": row.started_at,
        "completed_at": row.completed_at,
        "duration_secs": row.duration_secs,
    })
}

// ---------------------------------------------------------------------------
// Tauri commands
// ---------------------------------------------------------------------------

/// Start a benchmark run: insert a stub record, notify the sidecar to begin
/// inference, and return the run record immediately. The frontend then
/// connects to the SSE stream for progress updates.
#[tauri::command]
pub async fn start_run(
    model_id: String,
    dataset_id: String,
    display_name: Option<String>,
    batch_size: Option<i64>,
    device: Option<String>,
    state: State<'_, DbPool>,
) -> Result<Value, String> {
    let pool = &state.0;

    // ── Query model from DB ────────────────────────────────────────────────
    let model_row = sqlx::query_as::<_, (String, String, String, String)>(
        "SELECT file_path, format, display_name, metadata FROM models WHERE id = ?1",
    )
    .bind(&model_id)
    .fetch_optional(pool)
    .await
    .map_err(|e| format!("Failed to query model: {e}"))?
    .ok_or_else(|| format!("Model not found: {model_id}"))?;

    let (model_path, model_format, model_display_name, _model_metadata) = model_row;

    // ── Query dataset from DB ──────────────────────────────────────────────
    let dataset_row = sqlx::query_as::<_, (String, String, String, String)>(
        "SELECT root_path, format, display_name, class_names FROM datasets WHERE id = ?1",
    )
    .bind(&dataset_id)
    .fetch_optional(pool)
    .await
    .map_err(|e| format!("Failed to query dataset: {e}"))?
    .ok_or_else(|| format!("Dataset not found: {dataset_id}"))?;

    let (dataset_root_path, dataset_format, dataset_display_name, class_names_str) = dataset_row;

    // ── Parse class names ──────────────────────────────────────────────────
    let class_names: Vec<String> = serde_json::from_str(&class_names_str)
        .unwrap_or_default();

    // ── Detect task type from dataset format ───────────────────────────────
    let task_type = match dataset_format.as_str() {
        "coco" | "voc" => "detection",
        _ => "classification", // imagenet, huggingface
    };

    // ── Generate run metadata ──────────────────────────────────────────────
    let id = generate_id();
    let now = chrono_now();

    // Auto-generate display_name if not provided
    let run_display_name = display_name.unwrap_or_else(|| {
        let date_part = &now[..10]; // YYYY-MM-DD
        format!("{model_display_name} x {dataset_display_name} -- {date_part}")
    });

    let effective_batch_size = batch_size.unwrap_or(16);
    let effective_device = device.unwrap_or_else(|| "cpu".to_string());

    // ── Insert stub run record into SQLite ─────────────────────────────────
    sqlx::query(
        r#"
        INSERT INTO runs
            (id, display_name, model_id, dataset_id, status, task_type,
             batch_size, device, progress, batches_done, total_batches,
             metrics, per_class, confusion_matrix, predictions)
        VALUES (?1, ?2, ?3, ?4, 'running', ?5, ?6, ?7, 0.0, 0, 0,
                '{}', '[]', '[]', '[]')
        "#,
    )
    .bind(&id)
    .bind(&run_display_name)
    .bind(&model_id)
    .bind(&dataset_id)
    .bind(task_type)
    .bind(effective_batch_size)
    .bind(&effective_device)
    .execute(pool)
    .await
    .map_err(|e| format!("Failed to insert run into database: {e}"))?;

    // ── Notify sidecar to start inference ──────────────────────────────────
    let client = reqwest::Client::new();
    let sidecar_payload = json!({
        "run_id": id,
        "model_id": model_id,
        "model_path": model_path,
        "model_format": model_format,
        "dataset_id": dataset_id,
        "dataset_root_path": dataset_root_path,
        "dataset_format": dataset_format,
        "task_type": task_type,
        "batch_size": effective_batch_size,
        "device": effective_device,
        "class_names": class_names,
    });

    let sidecar_resp = client
        .post("http://127.0.0.1:8765/runs/start")
        .json(&sidecar_payload)
        .send()
        .await
        .map_err(|e| format!("Failed to reach sidecar for run start: {e}"))?;

    if !sidecar_resp.status().is_success() {
        let status = sidecar_resp.status();
        let body = sidecar_resp
            .text()
            .await
            .unwrap_or_else(|_| "unknown error".to_string());
        // Clean up the stub record so we don't leave orphaned rows
        let _ = sqlx::query("DELETE FROM runs WHERE id = ?1")
            .bind(&id)
            .execute(pool)
            .await;
        return Err(format!("Sidecar run start failed ({status}): {body}"));
    }

    // ── Return the run record immediately ──────────────────────────────────
    Ok(json!({
        "id": id,
        "display_name": run_display_name,
        "model_id": model_id,
        "dataset_id": dataset_id,
        "status": "running",
        "task_type": task_type,
        "batch_size": effective_batch_size,
        "device": effective_device,
        "progress": 0.0,
        "batches_done": 0,
        "total_batches": 0,
        "metrics": {},
        "per_class": [],
        "confusion_matrix": [],
        "predictions": [],
        "started_at": now,
        "completed_at": null,
        "duration_secs": null,
    }))
}

/// Return all runs from the database, ordered by start time (newest first).
#[tauri::command]
pub async fn list_runs(state: State<'_, DbPool>) -> Result<Value, String> {
    let pool = &state.0;

    let rows = sqlx::query_as::<_, RunRow>(
        r#"
        SELECT id, display_name, model_id, dataset_id, status, task_type,
               batch_size, device, progress, batches_done, total_batches,
               metrics, per_class, confusion_matrix, predictions,
               started_at, completed_at, duration_secs
        FROM runs
        ORDER BY started_at DESC
        "#,
    )
    .fetch_all(pool)
    .await
    .map_err(|e| format!("Failed to list runs: {e}"))?;

    let runs: Vec<Value> = rows.into_iter().map(run_row_to_json).collect();
    Ok(Value::Array(runs))
}

/// Return a single run by ID.
#[tauri::command]
pub async fn get_run(id: String, state: State<'_, DbPool>) -> Result<Value, String> {
    let pool = &state.0;

    let row = sqlx::query_as::<_, RunRow>(
        r#"
        SELECT id, display_name, model_id, dataset_id, status, task_type,
               batch_size, device, progress, batches_done, total_batches,
               metrics, per_class, confusion_matrix, predictions,
               started_at, completed_at, duration_secs
        FROM runs
        WHERE id = ?1
        "#,
    )
    .bind(&id)
    .fetch_optional(pool)
    .await
    .map_err(|e| format!("Failed to get run: {e}"))?
    .ok_or_else(|| format!("Run not found: {id}"))?;

    Ok(run_row_to_json(row))
}

/// Delete a run by ID. Returns `{"deleted": true, "id": "<id>"}`.
#[tauri::command]
pub async fn delete_run(id: String, state: State<'_, DbPool>) -> Result<Value, String> {
    let pool = &state.0;

    sqlx::query("DELETE FROM runs WHERE id = ?1")
        .bind(&id)
        .execute(pool)
        .await
        .map_err(|e| format!("Failed to delete run: {e}"))?;

    Ok(json!({ "deleted": true, "id": id }))
}

/// Update a run record with final benchmark results.
/// Called by the frontend after receiving a `complete` or `cancel` SSE event
/// to persist the final metrics into SQLite.
#[tauri::command]
pub async fn update_run_status(
    id: String,
    status: String,
    metrics: String,
    per_class: String,
    confusion_matrix: String,
    predictions: String,
    duration_secs: Option<f64>,
    state: State<'_, DbPool>,
) -> Result<Value, String> {
    let pool = &state.0;

    let completed_at = if status == "running" { None } else { Some(chrono_now()) };

    sqlx::query(
        r#"
        UPDATE runs
        SET status = ?2,
            metrics = ?3,
            per_class = ?4,
            confusion_matrix = ?5,
            predictions = ?6,
            duration_secs = ?7,
            completed_at = ?8
        WHERE id = ?1
        "#,
    )
    .bind(&id)
    .bind(&status)
    .bind(&metrics)
    .bind(&per_class)
    .bind(&confusion_matrix)
    .bind(&predictions)
    .bind(duration_secs)
    .bind(&completed_at)
    .execute(pool)
    .await
    .map_err(|e| format!("Failed to update run status: {e}"))?;

    // Fetch and return the updated record
    let row = sqlx::query_as::<_, RunRow>(
        r#"
        SELECT id, display_name, model_id, dataset_id, status, task_type,
               batch_size, device, progress, batches_done, total_batches,
               metrics, per_class, confusion_matrix, predictions,
               started_at, completed_at, duration_secs
        FROM runs
        WHERE id = ?1
        "#,
    )
    .bind(&id)
    .fetch_optional(pool)
    .await
    .map_err(|e| format!("Failed to fetch updated run: {e}"))?
    .ok_or_else(|| format!("Run not found after update: {id}"))?;

    Ok(run_row_to_json(row))
}
