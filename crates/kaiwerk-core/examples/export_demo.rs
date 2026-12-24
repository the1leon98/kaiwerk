//! Prints the first hours of the demo day as JSON. The frontend tests use this file:
//! `cargo run -p kaiwerk-core --example export_demo > apps/desktop/fixtures/demo.json`

use kaiwerk_core::demo::{DEMO_SEED, FIXTURE_HOURS, demo_day};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let demo = demo_day(DEMO_SEED, FIXTURE_HOURS)?;
    println!("{}", serde_json::to_string(&demo)?);
    Ok(())
}
