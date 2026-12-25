//! An invented terminal with reproducible demo data.

use serde::Serialize;

use crate::container::{Container, ContainerId, ContainerKind, ContainerSize, Departure};
use crate::fleet;
use crate::forecast::{Knowledge, LEARNED, Model};
use crate::layout::{Block, BlockKind, Slot, TerminalLayout};
use crate::pickup;
use crate::planner::Decision;
use crate::rng::Rng;
use crate::simulation::{Day, simulate};
use crate::snapshot::TerminalSnapshot;
use crate::yard::{Yard, YardError};

pub const DEMO_SEED: u64 = 20_261_224;
/// The saved copy for the frontend tests is short to keep the file small.
pub const FIXTURE_HOURS: u16 = 2;

/// The demo terminal at the start of the day and everything that happens afterwards.
#[derive(Debug, Clone, Serialize)]
pub struct DemoDay {
    pub knowledge: Knowledge,
    pub start: TerminalSnapshot,
    pub day: Day,
}

pub fn demo_day(seed: u64, hours: u16) -> Result<DemoDay, YardError> {
    let yard = demo_yard(seed)?;
    let model = &LEARNED.model;
    Ok(DemoDay {
        knowledge: LEARNED.clone(),
        start: TerminalSnapshot::simulated(&yard, model),
        day: simulate(&yard, seed, hours, &[], model),
    })
}

/// The same day once more, with the decisions of a person about the suggestions.
pub fn planned_day(
    seed: u64,
    hours: u16,
    decisions: &[Decision],
    model: &Model,
) -> Result<Day, YardError> {
    Ok(simulate(&demo_yard(seed)?, seed, hours, decisions, model))
}

/// The saved day in which all suggestions are accepted after a quarter of an hour.
pub fn planned_fixture() -> Result<Day, YardError> {
    let all = Decision {
        from: 900.0,
        container: None,
        accept: true,
    };
    planned_day(DEMO_SEED, FIXTURE_HOURS, &[all], &LEARNED.model)
}

/// Invented owner prefixes, used for demo data only.
const PREFIXES: [&str; 4] = ["KWDU", "KWEU", "KWFU", "KWGU"];

pub fn demo_layout() -> TerminalLayout {
    // One block for empty containers near the gate. They may be stacked higher.
    let blocks = ('A'..='Z')
        .map(|name| {
            let depot = name == 'Z';
            Block {
                name: name.to_string(),
                kind: if depot {
                    BlockKind::Depot
                } else {
                    BlockKind::Storage
                },
                bays: 37,
                rows: 10,
                tiers: if depot { 5 } else { 4 },
                // The last bay is single, so two pairs for 40-foot containers remain.
                reefer_bays: if depot { 0 } else { 5 },
            }
        })
        .collect();
    TerminalLayout {
        name: "KAIWERK Demo Terminal".into(),
        blocks,
        quay_cranes: fleet::BERTHS.iter().map(|b| b.cranes() as u16).sum(),
    }
}

/// Fills the demo terminal. The same seed always gives the same yard.
pub fn demo_yard(seed: u64) -> Result<Yard, YardError> {
    let layout = demo_layout();
    let mut rng = Rng::new(seed);
    let mut containers = Vec::new();

    for (block_index, block) in (0u16..).zip(&layout.blocks) {
        // Blocks differ in how full they are, as in a real yard.
        let fill = rng.range(42, 72);
        for pair in 0..block.bays / 2 {
            for row in 0..block.rows {
                let sizes: &[(u16, ContainerSize)] = if rng.percent(60) {
                    &[(0, ContainerSize::Forty)]
                } else {
                    &[(0, ContainerSize::Twenty), (1, ContainerSize::Twenty)]
                };
                for &(offset, size) in sizes {
                    let bay = pair * 2 + offset;
                    let height = (0..block.tiers).filter(|_| rng.percent(fill)).count() as u16;
                    for tier in 0..height {
                        let slot = Slot {
                            block: block_index,
                            bay,
                            row,
                            tier,
                        };
                        let serial = 100_000 + containers.len() as u32;
                        containers.push(random_container(&mut rng, block, slot, size, serial));
                    }
                }
            }
        }
    }
    Yard::new(layout, containers)
}

fn random_container(
    rng: &mut Rng,
    block: &Block,
    slot: Slot,
    size: ContainerSize,
    serial: u32,
) -> Container {
    let prefix = PREFIXES[rng.range(0, 3) as usize];
    let id = ContainerId::new(prefix, serial).expect("demo prefixes and serials are valid");
    let depot = block.kind == BlockKind::Depot;
    let kind = if block.has_power(slot.bay) && rng.percent(70) {
        ContainerKind::Reefer
    } else if depot || rng.percent(5) {
        ContainerKind::Empty
    } else {
        ContainerKind::Standard
    };
    let (tare, max) = match size {
        ContainerSize::Twenty => (2_300, 24_000),
        ContainerSize::Forty => (3_800, 30_000),
    };
    let weight_kg = if kind == ContainerKind::Empty {
        tare
    } else {
        rng.range(tare / 100 + 20, max / 100) * 100
    };
    let departure = match rng.range(1, 100) {
        1..=38 => Departure::Truck,
        39..=50 if kind != ContainerKind::Empty => Departure::Rail,
        51..=55 if kind == ContainerKind::Standard => Departure::Warehouse,
        _ => Departure::Ship,
    };
    let (pickup, departs_in_hours) =
        if departure == Departure::Truck && kind != ContainerKind::Empty {
            let (waiting, left) = pickup::waiting(rng, size, kind == ContainerKind::Reefer);
            (Some(waiting), left)
        } else {
            (None, rng.range(1, 120) as u16)
        };
    Container {
        id,
        size,
        kind,
        weight_kg,
        departure,
        departs_in_hours,
        pickup,
        slot,
    }
}
