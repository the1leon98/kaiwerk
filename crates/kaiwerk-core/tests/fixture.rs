#![allow(clippy::unwrap_used)]

use kaiwerk_core::TerminalSnapshot;
use kaiwerk_core::demo::{DEMO_SEED, demo_yard};

/// The frontend tests use a saved copy of the demo terminal. It must match the core.
#[test]
fn frontend_fixture_is_up_to_date() {
    let path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../apps/desktop/fixtures/demo.json"
    );
    let saved = std::fs::read_to_string(path).unwrap();
    let current =
        serde_json::to_string(&TerminalSnapshot::simulated(&demo_yard(DEMO_SEED).unwrap()))
            .unwrap();
    assert!(
        saved.trim_end() == current,
        "run the export_demo example to update the fixture"
    );
}
