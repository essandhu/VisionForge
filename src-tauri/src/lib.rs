mod datasets;
mod db;
mod models;
mod runs;
mod sidecar;

use std::sync::{Arc, Mutex};
use tauri::{Emitter, Manager};
use sidecar::SidecarState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Create sidecar state up-front so we can clone the Arc for the exit handler
    let sidecar_state = SidecarState(Arc::new(Mutex::new(None)));
    let sidecar_arc = sidecar_state.0.clone();

    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(sidecar_state)
        .setup(|app| {
            // ── Database ─────────────────────────────────────────────────────
            let (pool, db_path_str) = tauri::async_runtime::block_on(db::setup_db(app))?;
            app.manage(db::DbPool(pool, db_path_str));

            // ── Sidecar spawn ─────────────────────────────────────────────────
            sidecar::spawn_sidecar(app.handle())
                .map_err(|e| format!("Failed to spawn sidecar: {e}"))?;

            // ── Health polling → window transition ────────────────────────────
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                match sidecar::wait_for_sidecar(8765, 120).await {
                    Ok(()) => {
                        // Sidecar ready — close splash, reveal main window
                        if let Some(splash) = handle.get_webview_window("splashscreen") {
                            let _ = splash.close();
                        }
                        if let Some(main) = handle.get_webview_window("main") {
                            let _ = main.show();
                        }
                    }
                    Err(e) => {
                        eprintln!("[sidecar] Startup error: {e}");
                        // Emit error so the splashscreen (or main window) can display it
                        let _ = handle.emit("sidecar-error", &e);
                        // Open the main window anyway so the user can see the error
                        if let Some(splash) = handle.get_webview_window("splashscreen") {
                            let _ = splash.close();
                        }
                        if let Some(main) = handle.get_webview_window("main") {
                            let _ = main.show();
                        }
                    }
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_db_status,
            sidecar::get_sidecar_status,
            sidecar::restart_sidecar,
            models::load_model,
            models::list_models,
            models::delete_model,
            models::update_model,
            datasets::load_dataset,
            datasets::list_datasets,
            datasets::delete_dataset,
            runs::start_run,
            runs::list_runs,
            runs::get_run,
            runs::delete_run,
            runs::update_run_status,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(move |_app, event| {
            if let tauri::RunEvent::Exit = event {
                sidecar::kill_sidecar(&sidecar_arc);
                println!("[app] Sidecar terminated — clean exit.");
            }
        });
}

#[tauri::command]
async fn get_db_status(
    state: tauri::State<'_, db::DbPool>,
) -> Result<serde_json::Value, String> {
    let pool = &state.0;
    let db_path = &state.1;

    // Check connectivity
    let connected = sqlx::query("SELECT 1")
        .execute(pool)
        .await
        .is_ok();

    // Get latest migration version
    let migration_version = sqlx::query_scalar::<_, String>(
        "SELECT CAST(version AS TEXT) FROM _sqlx_migrations ORDER BY version DESC LIMIT 1",
    )
    .fetch_optional(pool)
    .await
    .ok()
    .flatten()
    .unwrap_or_else(|| "unknown".to_string());

    Ok(serde_json::json!({
        "connected": connected,
        "path": db_path,
        "migration_version": migration_version
    }))
}
