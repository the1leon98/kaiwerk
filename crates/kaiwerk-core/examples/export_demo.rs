//! Prints the demo terminal as JSON. The frontend tests use this file:
//! `cargo run -p kaiwerk-core --example export_demo > apps/desktop/src/fixtures/demo.json`

use kaiwerk_core::TerminalSnapshot;
use kaiwerk_core::demo::{DEMO_SEED, demo_yard};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let snapshot = TerminalSnapshot::simulated(&demo_yard(DEMO_SEED)?);
    println!("{}", serde_json::to_string(&snapshot)?);
    Ok(())
}
