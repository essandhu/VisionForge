use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePool, SqlitePoolOptions};
use tauri::Manager;

pub struct DbPool(pub SqlitePool, pub String);

pub async fn setup_db(app: &tauri::App) -> Result<(SqlitePool, String), Box<dyn std::error::Error>> {
    // Resolve the app data directory
    let app_data_dir = app
        .path()
        .app_data_dir()
        .expect("Failed to resolve app data directory");

    // Ensure the directory exists
    std::fs::create_dir_all(&app_data_dir)?;

    let db_path = app_data_dir.join("visionforge.db");

    // Configure SQLite connection options
    let opts = SqliteConnectOptions::new()
        .filename(&db_path)
        .journal_mode(SqliteJournalMode::Wal)
        .create_if_missing(true);

    // Create connection pool
    let pool = SqlitePoolOptions::new()
        .max_connections(5)
        .connect_with(opts)
        .await?;

    // Run migrations
    sqlx::migrate!("./migrations").run(&pool).await?;

    let db_path_str = db_path.to_string_lossy().to_string();
    Ok((pool, db_path_str))
}
