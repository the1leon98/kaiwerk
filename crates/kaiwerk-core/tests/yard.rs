#![allow(clippy::unwrap_used)]

use kaiwerk_core::demo::{DEMO_SEED, demo_layout, demo_yard};
use kaiwerk_core::forecast::LEARNED;
use kaiwerk_core::{
    Block, BlockKind, Container, ContainerId, ContainerKind, ContainerSize, Departure, Slot,
    TerminalLayout, TerminalSnapshot, Yard, YardError,
};

fn small_layout() -> TerminalLayout {
    TerminalLayout {
        name: "Test".into(),
        blocks: vec![Block {
            name: "A".into(),
            kind: BlockKind::Storage,
            bays: 4,
            rows: 1,
            tiers: 3,
            reefer_bays: 1,
        }],
        quay_cranes: 1,
    }
}

fn container(serial: u32, size: ContainerSize, bay: u16, tier: u16, hours: u16) -> Container {
    Container {
        id: ContainerId::new("KWDU", serial).unwrap(),
        size,
        kind: ContainerKind::Standard,
        weight_kg: 10_000,
        departure: Departure::Truck,
        departs_in_hours: hours,
        pickup: None,
        slot: Slot {
            block: 0,
            bay,
            row: 0,
            tier,
        },
    }
}

use ContainerSize::{Forty, Twenty};

#[test]
fn accepts_a_stack_in_any_input_order() {
    let yard = Yard::new(
        small_layout(),
        vec![container(2, Forty, 0, 1, 5), container(1, Forty, 0, 0, 9)],
    )
    .unwrap();
    assert_eq!(yard.used_teu(), 4);
    let second_bay = Slot {
        block: 0,
        bay: 1,
        row: 0,
        tier: 1,
    };
    assert_eq!(
        yard.at(second_bay).unwrap().id.as_str()[..10],
        *"KWDU000002"
    );
}

#[test]
fn rejects_every_broken_rule() {
    let check = |containers: Vec<Container>| Yard::new(small_layout(), containers).unwrap_err();

    assert!(matches!(
        check(vec![container(1, Twenty, 0, 1, 1)]),
        YardError::Floating(_)
    ));
    assert!(matches!(
        check(vec![container(1, Forty, 3, 0, 1)]),
        YardError::OutsideYard(_)
    ));
    assert!(matches!(
        check(vec![container(1, Twenty, 0, 3, 1)]),
        YardError::OutsideYard(_)
    ));
    assert!(matches!(
        check(vec![
            container(1, Forty, 0, 0, 1),
            container(2, Twenty, 1, 0, 1)
        ]),
        YardError::SlotTaken(_)
    ));
    assert!(matches!(
        check(vec![
            container(1, Forty, 0, 0, 1),
            container(2, Twenty, 0, 1, 1)
        ]),
        YardError::MixedSizes(_)
    ));
    assert!(matches!(
        check(vec![
            container(1, Twenty, 0, 0, 1),
            container(1, Twenty, 1, 0, 1)
        ]),
        YardError::DuplicateId(_)
    ));
    let mut reefer = container(1, Twenty, 0, 0, 1);
    reefer.kind = ContainerKind::Reefer;
    assert!(matches!(check(vec![reefer]), YardError::NoPower(_)));

    let mut other_block = container(1, Twenty, 0, 0, 1);
    other_block.slot.block = 9;
    assert!(matches!(
        check(vec![other_block]),
        YardError::OutsideYard(_)
    ));
}

#[test]
fn reports_the_next_free_slot_and_skips_full_stacks() {
    let empty = Yard::new(small_layout(), vec![]).unwrap();
    assert_eq!(empty.next_free_slots().len(), 4);
    assert!(empty.next_free_slots().iter().all(|slot| slot.tier == 0));

    let yard = Yard::new(
        small_layout(),
        vec![
            container(1, Twenty, 0, 0, 1),
            container(2, Twenty, 0, 1, 1),
            container(3, Twenty, 0, 2, 1),
            container(4, Forty, 2, 0, 1),
        ],
    )
    .unwrap();
    let free: Vec<(u16, u16)> = yard
        .next_free_slots()
        .iter()
        .map(|slot| (slot.bay, slot.tier))
        .collect();
    assert_eq!(free, [(1, 0), (2, 1), (3, 1)]);
}

#[test]
fn counts_only_containers_above_that_leave_later() {
    let yard = Yard::new(
        small_layout(),
        vec![
            container(1, Twenty, 0, 0, 10),
            container(2, Twenty, 0, 1, 5),
            container(3, Twenty, 0, 2, 20),
        ],
    )
    .unwrap();
    let counts: Vec<u16> = TerminalSnapshot::simulated(&yard, &LEARNED.model)
        .containers
        .iter()
        .map(|view| view.blocked_by)
        .collect();
    // The lowest is blocked by the top one only, the middle one as well, the top one is free.
    assert_eq!(counts, [1, 1, 0]);
}

#[test]
fn same_departure_time_does_not_block() {
    let yard = Yard::new(
        small_layout(),
        vec![container(1, Twenty, 0, 0, 7), container(2, Twenty, 0, 1, 7)],
    )
    .unwrap();
    let start = TerminalSnapshot::simulated(&yard, &LEARNED.model);
    assert_eq!(start.containers[0].blocked_by, 0);
}

#[test]
fn demo_yard_is_valid_for_many_seeds() {
    for seed in 0..50 {
        let yard = demo_yard(seed).unwrap();
        assert!(yard.containers().iter().all(|c| c.id.is_valid()));
        assert!(yard.used_teu() <= demo_layout().capacity_teu());
    }
}

#[test]
fn demo_yard_is_reproducible_and_realistically_filled() {
    let json = |seed| {
        serde_json::to_string(&TerminalSnapshot::simulated(
            &demo_yard(seed).unwrap(),
            &LEARNED.model,
        ))
    };
    assert_eq!(json(DEMO_SEED).unwrap(), json(DEMO_SEED).unwrap());
    assert_ne!(json(1).unwrap(), json(2).unwrap());

    let yard = demo_yard(DEMO_SEED).unwrap();
    let fill = f64::from(yard.used_teu()) / f64::from(yard.layout().capacity_teu());
    assert!((0.5..0.75).contains(&fill), "fill level is {fill:.2}");
}
