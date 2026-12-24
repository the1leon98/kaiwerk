#![allow(clippy::unwrap_used)]

use std::collections::HashMap;

use kaiwerk_core::demo::{DEMO_SEED, demo_yard};
use kaiwerk_core::geometry::{Geometry, Point};
use kaiwerk_core::journey::{Check, STAGES, Stage, Trade};
use kaiwerk_core::simulation::{Day, Key, MoveKind, Place, simulate};
use kaiwerk_core::{ContainerSize, Yard};

fn day(seed: u64, hours: u16) -> (Yard, Day) {
    let yard = demo_yard(seed).unwrap();
    let day = simulate(&yard, seed, hours);
    (yard, day)
}

fn distance(a: Point, b: Point) -> f64 {
    ((a.x - b.x).powi(2) + (a.y - b.y).powi(2) + (a.z - b.z).powi(2)).sqrt()
}

/// Replays all moves and checks every pick-up and set-down against the stacking rules.
fn replay(yard: &Yard, day: &Day) {
    let sizes: Vec<ContainerSize> = yard
        .containers()
        .iter()
        .map(|c| c.size)
        .chain(day.arrivals.iter().map(|a| a.size))
        .collect();
    let mut stacks: HashMap<(u16, u16, u16), Vec<usize>> = HashMap::new();
    for (index, c) in yard.containers().iter().enumerate() {
        for part in 0..c.size.bays() {
            let key = (c.slot.block, c.slot.bay + part, c.slot.row);
            stacks.entry(key).or_default().push(index);
        }
    }
    // Set-downs count at their end, pick-ups at their start.
    let mut events: Vec<(f64, bool, usize)> = Vec::new();
    for (index, item) in day.moves.iter().enumerate() {
        if matches!(item.from, Place::Yard { .. }) {
            events.push((item.start(), false, index));
        }
        if matches!(item.to, Place::Yard { .. }) {
            events.push((item.end(), true, index));
        }
    }
    events.sort_by(|a, b| a.0.total_cmp(&b.0));
    for (t, set_down, index) in events {
        let item = &day.moves[index];
        let place = if set_down { item.to } else { item.from };
        let Place::Yard { slot } = place else {
            unreachable!()
        };
        for part in 0..sizes[item.container].bays() {
            let stack = stacks
                .entry((slot.block, slot.bay + part, slot.row))
                .or_default();
            if set_down {
                assert_eq!(stack.len(), usize::from(slot.tier), "set-down at {t}");
                if let Some(&below) = stack.last() {
                    assert_eq!(sizes[below], sizes[item.container], "mixed stack at {t}");
                }
                stack.push(item.container);
                assert!(
                    stack.len() <= usize::from(yard.layout().blocks[usize::from(slot.block)].tiers)
                );
            } else {
                assert_eq!(stack.pop(), Some(item.container), "pick-up at {t}");
            }
        }
    }
}

#[test]
fn every_move_follows_the_stacking_rules() {
    for seed in [DEMO_SEED, 1, 2, 3, 4, 5] {
        let (yard, day) = day(seed, 24);
        replay(&yard, &day);
    }
}

#[test]
fn is_reproducible() {
    let json = |seed| serde_json::to_string(&day(seed, 3).1).unwrap();
    assert_eq!(json(7), json(7));
    assert_ne!(json(7), json(8));
}

#[test]
fn time_never_runs_backwards_and_nothing_jumps() {
    let (_, day) = day(DEMO_SEED, 24);
    let check = |name: &str, keys: &[Key], max_speed: f64| {
        for pair in keys.windows(2) {
            let (a, b) = (pair[0], pair[1]);
            assert!(b.t >= a.t, "{name}: {} after {}", b.t, a.t);
            let way = distance(a.at, b.at);
            let limit = (b.t - a.t) * max_speed + 0.1;
            assert!(
                way <= limit,
                "{name}: {way:.1} m in {:.1} s at {:.0}",
                b.t - a.t,
                a.t
            );
        }
    };
    day.quay_cranes
        .iter()
        .for_each(|k| check("quay crane", k, 3.0));
    day.block_cranes
        .iter()
        .for_each(|k| check("block crane", k, 4.0));
    day.vehicles.iter().for_each(|k| check("vehicle", k, 6.1));
    day.trucks.iter().for_each(|k| check("truck", k, 6.1));
    day.tractors.iter().for_each(|k| check("tractor", k, 6.1));
    day.rail_cranes
        .iter()
        .for_each(|k| check("rail crane", k, 3.0));
    day.trains.iter().for_each(|t| check("train", &t.keys, 5.1));
    day.warehouse
        .forklifts
        .iter()
        .for_each(|k| check("forklift", k, 3.0));
    day.ships.iter().for_each(|s| check("ship", &s.keys, 3.6));
    day.moves
        .iter()
        .for_each(|m| check("container", &m.keys, 6.1));
}

#[test]
fn moves_start_and_end_where_they_say() {
    let (yard, day) = day(DEMO_SEED, 24);
    let geometry = Geometry::new(yard.layout());
    for item in &day.moves {
        let size = yard.containers().get(item.container).map_or_else(
            || day.arrivals[item.container - yard.containers().len()].size,
            |c| c.size,
        );
        for (place, key) in [
            (item.from, item.keys[0]),
            (item.to, item.keys[item.keys.len() - 1]),
        ] {
            match place {
                Place::Yard { slot } => {
                    assert!(distance(geometry.slot(yard.layout(), slot, size), key.at) < 0.01);
                }
                Place::Ship { ship, .. } => {
                    let ship = &day.ships[ship];
                    assert!(key.t >= ship.berthed);
                    assert!(ship.departs.is_none_or(|departs| key.t <= departs));
                }
                Place::Train { train, at } => {
                    let train = &day.trains[train];
                    let middle = train.keys[1].at;
                    assert!((middle.x + at.x - key.at.x).abs() < 0.01);
                    assert!(key.t >= train.halts);
                    assert!(train.departs.is_none_or(|departs| key.t <= departs));
                }
                Place::Area { at, .. } => assert!(distance(at, key.at) < 0.01),
                Place::Truck { .. } => assert!(key.at.x.abs() > 1000.0),
            }
        }
    }
}

#[test]
fn a_day_contains_all_kinds_of_work() {
    let (_, day) = day(DEMO_SEED, 24);
    let count = |kind| day.moves.iter().filter(|m| m.kind == kind).count();
    let counts = [
        count(MoveKind::Import),
        count(MoveKind::Export),
        count(MoveKind::Delivery),
        count(MoveKind::Pickup),
        count(MoveKind::Rehandle),
        count(MoveKind::Customs),
        count(MoveKind::Rail),
        count(MoveKind::Warehouse),
    ];
    println!("moves {counts:?}, ships {}", day.ships.len());
    for ship in &day.ships {
        println!(
            "  {} {:.0} {:.0} {:?}",
            ship.name, ship.arrives, ship.berthed, ship.departs
        );
    }
    let long = |kind| {
        let times: Vec<f64> = day
            .moves
            .iter()
            .filter(|m| m.kind == kind)
            .map(|m| m.end() - m.start())
            .collect();
        (
            times.iter().sum::<f64>() / times.len() as f64,
            times.iter().copied().fold(0.0, f64::max),
        )
    };
    println!(
        "import {:?} export {:?} pickup {:?} delivery {:?}",
        long(MoveKind::Import),
        long(MoveKind::Export),
        long(MoveKind::Pickup),
        long(MoveKind::Delivery)
    );
    assert!(counts.iter().all(|&n| n > 12), "{counts:?}");
    assert!(day.ships.len() >= 4);
}

fn at(keys: &[Key], t: f64) -> Point {
    let next = keys.partition_point(|key| key.t <= t);
    if next == 0 {
        return keys[0].at;
    }
    let a = keys[next - 1];
    let Some(b) = keys.get(next) else { return a.at };
    let share = (t - a.t) / (b.t - a.t);
    Point {
        x: a.at.x + (b.at.x - a.at.x) * share,
        y: 0.0,
        z: a.at.z + (b.at.z - a.at.z) * share,
    }
}

#[test]
fn ships_never_touch_each_other() {
    for seed in [DEMO_SEED, 1, 2, 3] {
        let (_, day) = day(seed, 24);
        for (index, a) in day.ships.iter().enumerate() {
            for b in &day.ships[index + 1..] {
                let class = |kind| day.ship_classes.iter().find(|c| c.kind == kind).unwrap();
                let (first, second) = (class(a.kind), class(b.kind));
                let length = f64::midpoint(first.length, second.length) + 20.0;
                let beam = f64::midpoint(first.beam, second.beam) + 5.0;
                let there = |ship: &kaiwerk_core::simulation::Ship, t: f64| {
                    let end = ship.keys[ship.keys.len() - 1].t;
                    t >= ship.keys[0].t && (ship.departs.is_none() || t <= end)
                };
                for step in 0..8640 {
                    let t = f64::from(step) * 10.0;
                    if !there(a, t) || !there(b, t) {
                        continue;
                    }
                    let (p, q) = (at(&a.keys, t), at(&b.keys, t));
                    assert!(
                        (p.x - q.x).abs() > length || (p.z - q.z).abs() > beam,
                        "{} and {} at {t}",
                        a.name,
                        b.name
                    );
                }
            }
        }
    }
}

#[test]
fn quay_cranes_keep_their_distance() {
    let (_, day) = day(DEMO_SEED, 24);
    for pair in day.quay_cranes.windows(2) {
        for step in 0..8640 {
            let t = f64::from(step) * 10.0;
            let gap = (at(&pair[0], t).x - at(&pair[1], t).x).abs();
            assert!(gap > 24.0, "{gap:.1} m at {t}");
        }
    }
}

#[test]
fn steps_of_a_container_follow_each_other() {
    for seed in [DEMO_SEED, 1, 2] {
        let (_, day) = day(seed, 24);
        for (index, cargo) in day.cargo.iter().enumerate() {
            let mut last = i64::MIN;
            let mut open = false;
            for &(stage, time) in &cargo.steps {
                let Some(time) = time else {
                    open = true;
                    continue;
                };
                assert!(
                    !open,
                    "container {index}: {:?} after an open step",
                    STAGES[stage]
                );
                assert!(
                    time >= last,
                    "container {index}: {:?} too early",
                    STAGES[stage]
                );
                last = time;
            }
        }
    }
}

#[test]
fn nothing_leaves_before_customs_and_shipping_line_agree() {
    let (_, day) = day(DEMO_SEED, 24);
    let time = |container: usize, stage: Stage| {
        day.cargo[container]
            .steps
            .iter()
            .find(|step| STAGES[step.0] == stage)
            .and_then(|step| step.1)
    };
    for item in &day.moves {
        let cargo = &day.cargo[item.container];
        let leaves = match item.kind {
            MoveKind::Pickup => true,
            MoveKind::Rail => matches!(item.to, Place::Train { .. }),
            MoveKind::Warehouse => matches!(item.from, Place::Yard { .. }),
            _ => false,
        };
        if leaves && cargo.trade == Trade::Import {
            let released = time(item.container, Stage::Released).unwrap() as f64;
            assert!(released <= item.start() + 1.0);
        }
        if item.kind == MoveKind::Export && cargo.trade == Trade::Export {
            let cleared = time(item.container, Stage::ExportCleared).unwrap() as f64;
            assert!(cleared <= item.start() + 1.0);
        }
    }
    let count = |check| day.cargo.iter().filter(|c| c.check == check).count();
    assert!(count(Check::Xray) > count(Check::Inspection));
    assert!(count(Check::Inspection) > 5);
}

#[test]
fn pallets_are_never_in_two_places() {
    let (_, day) = day(DEMO_SEED, 24);
    let warehouse = &day.warehouse;
    let mut places = std::collections::HashSet::new();
    for lot in &warehouse.lots {
        assert_eq!(lot.at.len(), lot.pallets);
        for at in &lot.at {
            assert!(
                places.insert(at.map(|v| (v * 100.0) as i64)),
                "{at:?} is used twice"
            );
        }
    }
    for forklift in 0..warehouse.forklifts.len() {
        let mut last = 0.0;
        for carry in warehouse.carries.iter().filter(|c| c.forklift == forklift) {
            assert!(carry.pick >= last && carry.drop > carry.pick);
            last = carry.drop;
        }
    }
    assert!(warehouse.lots.iter().any(|lot| lot.container.is_some()));
}
