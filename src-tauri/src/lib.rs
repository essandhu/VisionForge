mod db;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            let pool = tauri::async_runtime::block_on(db::setup_db(app))?;
            app.manage(db::DbPool(pool));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![get_db_status])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[tauri::command]
async fn get_db_status(
    state: tauri::State<'_, db::DbPool>,
) -> Result<serde_json::Value, String> {
    let pool = &state.0;
    sqlx::query("SELECT 1")
        .execute(pool)
        .await
        .map_err(|e| e.to_string())?;

    // Get database file path info
    Ok(serde_json::json!({
        "ok": true,
        "message": "Database is accessible"
    }))
}
