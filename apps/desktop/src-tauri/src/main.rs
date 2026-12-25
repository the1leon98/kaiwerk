// No console window next to the app in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::LazyLock;
use std::thread;

use kaiwerk_core::demo::{DEMO_SEED, demo_day, planned_day};
use kaiwerk_core::forecast::{LEARNED, Model, UNLEARNED};
use kaiwerk_core::planner::Decision;
use kaiwerk_core::simulation::Tally;
use serde::Serialize;
use tauri::ipc::Response;

const DAY_HOURS: u16 = 24;

/// The day without any decision as JSON. It is calculated while the window opens.
static FIRST_DAY: LazyLock<Result<String, String>> =
    LazyLock::new(|| json(demo_day(DEMO_SEED, DAY_HOURS)));

/// Figures of the day in which all suggestions are accepted from the start.
static BEST: LazyLock<Result<Tally, String>> = LazyLock::new(|| all_accepted(&LEARNED.model));

/// The same, but the planner expects every truck after the same average time.
static BEST_UNLEARNED: LazyLock<Result<Tally, String>> = LazyLock::new(|| all_accepted(&UNLEARNED));

fn all_accepted(model: &Model) -> Result<Tally, String> {
    let all = Decision {
        from: 0.0,
        container: None,
        accept: true,
    };
    planned_day(DEMO_SEED, DAY_HOURS, &[all], model)
        .map(|day| day.tally())
        .map_err(|error| error.to_string())
}

fn json<T: Serialize, E: ToString>(value: Result<T, E>) -> Result<String, String> {
    let value = value.map_err(|error| error.to_string())?;
    serde_json::to_string(&value).map_err(|error| error.to_string())
}

#[tauri::command(async)]
fn load_day() -> Result<Response, String> {
    FIRST_DAY.clone().map(Response::new)
}

#[tauri::command(async)]
fn best_tally() -> Result<Tally, String> {
    BEST.clone()
}

#[tauri::command(async)]
fn unlearned_tally() -> Result<Tally, String> {
    BEST_UNLEARNED.clone()
}

/// The day with the decisions of the user. Everything before the first one stays the same.
#[tauri::command(async)]
fn replan(decisions: Vec<Decision>) -> Result<Response, String> {
    let day = planned_day(DEMO_SEED, DAY_HOURS, &decisions, &LEARNED.model);
    json(day).map(Response::new)
}

fn main() {
    thread::spawn(|| LazyLock::force(&FIRST_DAY));
    // One after the other, so that they do not slow down the start.
    thread::spawn(|| {
        LazyLock::force(&BEST);
        LazyLock::force(&BEST_UNLEARNED);
    });
    let result = tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            load_day,
            best_tally,
            unlearned_tally,
            replan
        ])
        .run(tauri::generate_context!());
    if let Err(error) = result {
        eprintln!("KAIWERK could not start: {error}");
        std::process::exit(1);
    }
}
