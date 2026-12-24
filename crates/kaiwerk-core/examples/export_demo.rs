//! Writes the demo data for the frontend tests:
//! `cargo run --release -p kaiwerk-core --example export_demo -- apps/desktop/fixtures`

use kaiwerk_core::demo::{DEMO_SEED, FIXTURE_HOURS, demo_day, planned_fixture};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let folder = std::env::args().nth(1).ok_or("the folder is missing")?;
    let demo = serde_json::to_string(&demo_day(DEMO_SEED, FIXTURE_HOURS)?)?;
    std::fs::write(format!("{folder}/demo.json"), demo + "\n")?;
    let planned = serde_json::to_string(&planned_fixture()?)?;
    std::fs::write(format!("{folder}/planned.json"), planned + "\n")?;
    Ok(())
}
