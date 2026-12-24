// No console window next to the app in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use kaiwerk_core::demo::{DEMO_SEED, DemoDay, demo_day};

const DAY_HOURS: u16 = 24;

#[tauri::command(async)]
fn load_day() -> Result<DemoDay, String> {
    demo_day(DEMO_SEED, DAY_HOURS).map_err(|error| error.to_string())
}

fn main() {
    let result = tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![load_day])
        .run(tauri::generate_context!());
    if let Err(error) = result {
        eprintln!("KAIWERK could not start: {error}");
        std::process::exit(1);
    }
}
