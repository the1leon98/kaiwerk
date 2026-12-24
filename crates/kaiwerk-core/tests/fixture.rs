#![allow(clippy::unwrap_used)]

use kaiwerk_core::demo::{DEMO_SEED, FIXTURE_HOURS, demo_day, planned_fixture};

/// The frontend tests use saved copies of the demo data. They must match the core.
fn check(name: &str, current: &str) {
    let folder = concat!(env!("CARGO_MANIFEST_DIR"), "/../../apps/desktop/fixtures");
    let saved = std::fs::read_to_string(format!("{folder}/{name}")).unwrap();
    assert!(
        saved.trim_end() == current,
        "run the export_demo example to update {name}"
    );
}

#[test]
fn frontend_fixture_is_up_to_date() {
    let demo = demo_day(DEMO_SEED, FIXTURE_HOURS).unwrap();
    check("demo.json", &serde_json::to_string(&demo).unwrap());
}

#[test]
fn planned_fixture_is_up_to_date() {
    let planned = planned_fixture().unwrap();
    check("planned.json", &serde_json::to_string(&planned).unwrap());
}
