// No console window next to the app in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use kaiwerk_core::TerminalSnapshot;
use kaiwerk_core::demo::{DEMO_SEED, demo_yard};

#[tauri::command]
fn load_terminal() -> Result<TerminalSnapshot, String> {
    demo_yard(DEMO_SEED)
        .map(|yard| TerminalSnapshot::simulated(&yard))
        .map_err(|error| error.to_string())
}

fn main() {
    let result = tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![load_terminal])
        .run(tauri::generate_context!());
    if let Err(error) = result {
        eprintln!("KAIWERK could not start: {error}");
        std::process::exit(1);
    }
}
