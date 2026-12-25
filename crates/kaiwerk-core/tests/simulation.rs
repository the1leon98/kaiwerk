#![allow(clippy::unwrap_used, clippy::disallowed_methods)]

use std::collections::HashMap;
use std::sync::{Arc, LazyLock, Mutex, OnceLock};

use kaiwerk_core::demo::{DEMO_SEED, demo_day, demo_yard};
use kaiwerk_core::forecast::{LEARNED, UNLEARNED};
use kaiwerk_core::geometry::{Geometry, Point};
use kaiwerk_core::journey::{Check, STAGES, Stage, Trade};
use kaiwerk_core::planner::Decision;
use kaiwerk_core::simulation::traffic::{Build, Footprint, footprints, pose};
use kaiwerk_core::simulation::{Arrival, Day, Key, MoveKind, Place, Tally, simulate};
use kaiwerk_core::snapshot::ContainerView;
use kaiwerk_core::{ContainerSize, Yard};

type Simulated = (Yard, Day);
type Shared = Arc<OnceLock<Arc<Simulated>>>;

/// Several tests look at the same days, so every day is only simulated once.
fn day(seed: u64, hours: u16) -> Arc<Simulated> {
    static DAYS: LazyLock<Mutex<HashMap<(u64, u16), Shared>>> = LazyLock::new(Mutex::default);
    let known = Arc::clone(DAYS.lock().unwrap().entry((seed, hours)).or_default());
    Arc::clone(known.get_or_init(|| Arc::new(simulated(seed, hours))))
}

fn simulated(seed: u64, hours: u16) -> Simulated {
    let yard = demo_yard(seed).unwrap();
    let day = simulate(&yard, seed, hours, &[], &LEARNED.model);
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
        let (yard, day) = &*day(seed, 24);
        replay(yard, day);
    }
}

#[test]
fn is_reproducible() {
    let json = |seed| serde_json::to_string(&simulated(seed, 3).1).unwrap();
    assert_eq!(json(7), json(7));
    assert_ne!(json(7), json(8));
}

#[test]
fn time_never_runs_backwards_and_nothing_jumps() {
    let day = &day(DEMO_SEED, 24).1;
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
    let (yard, day) = &*day(DEMO_SEED, 24);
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
                Place::Truck { .. } => assert!(key.at.z > 1000.0),
            }
        }
    }
}

#[test]
fn a_day_contains_all_kinds_of_work() {
    let day = &day(DEMO_SEED, 24).1;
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
        let day = &day(seed, 24).1;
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
    let day = &day(DEMO_SEED, 24).1;
    for pair in day.quay_cranes.windows(2) {
        for step in 0..8640 {
            let t = f64::from(step) * 10.0;
            let gap = (at(&pair[0], t).x - at(&pair[1], t).x).abs();
            assert!(gap > 24.0, "{gap:.1} m at {t}");
        }
    }
}

/// The cranes share their rails, and each is about 25 m wide.
#[test]
fn railway_cranes_keep_their_distance() {
    let day = &day(DEMO_SEED, 24).1;
    assert_eq!(day.rail_cranes.len(), 4);
    for pair in day.rail_cranes.windows(2) {
        for step in 0..8640 {
            let t = f64::from(step) * 10.0;
            let gap = at(&pair[1], t).x - at(&pair[0], t).x;
            assert!(gap > 26.0, "{gap:.1} m at {t}");
        }
    }
}

/// Numbers that the real terminal in Altenwerder has as well.
#[test]
fn has_the_size_of_altenwerder() {
    let (yard, day) = &*day(DEMO_SEED, 24);
    let geometry = Geometry::new(yard.layout());
    assert_eq!(yard.layout().blocks.len(), 26);
    assert!(
        yard.layout()
            .blocks
            .iter()
            .all(|b| b.bays == 37 && b.rows == 10)
    );
    assert_eq!(day.quay_cranes.len(), 14);
    assert_eq!(geometry.tracks.len(), 9);
    // Containers never reach into the lanes at the ends of a block.
    assert!(geometry.yard_start > geometry.waterside + 7.0);
    assert!((geometry.yard_end - 385.0).abs() < 0.01);
}

#[test]
fn steps_of_a_container_follow_each_other() {
    for seed in [DEMO_SEED, 1, 2] {
        let day = &day(seed, 24).1;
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
    let day = &day(DEMO_SEED, 24).1;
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
    let day = &day(DEMO_SEED, 24).1;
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

/// Every vehicle of the day with its build and its path.
fn vehicles(day: &Day) -> Vec<(String, Build, &[Key])> {
    let mut list: Vec<(String, Build, &[Key])> = Vec::new();
    for (name, build, paths) in [
        ("carrier", Build::Carrier, &day.vehicles),
        ("tractor", Build::Truck, &day.tractors),
        ("truck", Build::Truck, &day.trucks),
    ] {
        for (index, keys) in paths
            .iter()
            .enumerate()
            .filter(|(_, keys)| !keys.is_empty())
        {
            list.push((format!("{name} {index}"), build, keys));
        }
    }
    list
}

/// Forklifts of the warehouse. Their hall has its own ground, trucks only stand at its doors.
fn forklifts(day: &Day) -> Vec<(String, Build, &[Key])> {
    let paths = day.warehouse.forklifts.iter().enumerate();
    paths
        .map(|(index, keys)| (format!("forklift {index}"), Build::Forklift, &keys[..]))
        .collect()
}

#[test]
fn forklifts_never_touch_each_other_or_a_rack() {
    for seed in [DEMO_SEED, 1, 2] {
        let day = &day(seed, 24).1;
        let fleet = forklifts(day);
        let racks = &day.warehouse.racks;
        let length = (racks.columns - 1) as f64 * racks.column;
        for step in 0..86_400 {
            let t = f64::from(step);
            let shapes: Vec<Footprint> = fleet
                .iter()
                .flat_map(|(_, build, keys)| footprints(*build, keys, t))
                .collect();
            for (index, shape) in shapes.iter().enumerate() {
                for other in &shapes[..index] {
                    assert!(!shape.touches(other), "{index} at {t}: {shape:?} {other:?}");
                }
                // Only the forks and their pallet go into a rack, straight ahead.
                if shape.ahead[0].abs() > 0.999 {
                    continue;
                }
                for rack in 0..racks.count {
                    let shelves = Footprint {
                        x: racks.first + rack as f64 * racks.pitch,
                        z: racks.start + length / 2.0,
                        ahead: [0.0, 1.0],
                        half_length: length / 2.0 + 0.7,
                        half_width: 1.32,
                    };
                    assert!(!shape.touches(&shelves), "{index} in rack {rack} at {t}");
                }
            }
        }
    }
}

/// A pallet lies on the forks when it leaves its rack and when it reaches it.
#[test]
fn forks_reach_the_pallets() {
    let warehouse = &day(DEMO_SEED, 24).1.warehouse;
    for carry in &warehouse.carries {
        let time = if carry.out { carry.pick } else { carry.drop };
        let key = pose(&warehouse.forklifts[carry.forklift], time);
        let [x, y, z] = warehouse.lots[carry.lot].at[carry.pallet];
        let forks = (
            key.at.x + key.heading.sin() * 1.38,
            key.at.z + key.heading.cos() * 1.38,
        );
        assert!((forks.0 - x).hypot(forks.1 - z) < 0.03, "{carry:?}");
        assert!((key.at.y - y).abs() < 0.15, "{carry:?}");
    }
}

/// The wheels roll: what stands on the axles never moves sideways and never turns on the spot.
#[test]
fn vehicles_never_slide_sideways() {
    let day = &day(DEMO_SEED, 24).1;
    for (name, build, keys) in vehicles(day).into_iter().chain(forklifts(day)) {
        for pair in keys.windows(2) {
            for part in 0..4 {
                let time = |i: i32| pair[0].t + (pair[1].t - pair[0].t) * f64::from(i) / 4.0;
                let (a, b) = (pose(keys, time(part)), pose(keys, time(part + 1) - 1e-6));
                let axles = |key: &Key| {
                    let back = build.axles();
                    (
                        key.at.x - key.heading.sin() * back,
                        key.at.z - key.heading.cos() * back,
                    )
                };
                let (from, to) = (axles(&a), axles(&b));
                let (dx, dz) = (to.0 - from.0, to.1 - from.1);
                let middle = f64::midpoint(a.heading, b.heading);
                let sideways = (dx * middle.cos() - dz * middle.sin()).abs();
                assert!(
                    sideways < 0.02,
                    "{name} slides {sideways:.2} m at {:.0}",
                    a.t
                );
                let turn = (b.heading - a.heading).abs();
                assert!(
                    turn * (build.radius() - 0.1) <= dx.hypot(dz) + 0.05,
                    "{name} turns on the spot at {:.0}",
                    a.t
                );
            }
        }
    }
}

#[test]
fn vehicles_never_touch_each_other_or_a_crane() {
    let days = [
        day(DEMO_SEED, 24),
        day(1, 24),
        day(2, 24),
        planned(DEMO_SEED),
    ];
    for (number, day) in days.iter().enumerate() {
        let (yard, day) = &**day;
        let geometry = Geometry::new(yard.layout());
        let fleet = vehicles(day);
        // Legs of the block cranes, which only drive along their rails.
        let rails = geometry.crane_gauge / 2.0;
        for step in 0..28_800 {
            let t = f64::from(step) * 3.0;
            let mut cells: HashMap<(i32, i32), Vec<(usize, Footprint)>> = HashMap::new();
            for (index, (name, build, keys)) in fleet.iter().enumerate() {
                let there =
                    !name.starts_with("truck") || (keys[0].t <= t && t <= keys[keys.len() - 1].t);
                if !there {
                    continue;
                }
                for shape in footprints(*build, keys, t) {
                    if name.starts_with("carrier") {
                        assert!(
                            shape.z - shape.half_width > geometry.quay_rails[1] + 1.5,
                            "{name} below a quay crane"
                        );
                    }
                    for (block, center) in geometry.block_centers.iter().enumerate() {
                        if (center - shape.x).abs() > 30.0 {
                            continue;
                        }
                        let crane = pose(&day.block_cranes[block], t).at.z;
                        for side in [-1.0, 1.0] {
                            let leg = Footprint {
                                x: center + side * rails,
                                z: crane,
                                ahead: [0.0, 1.0],
                                half_length: 6.0,
                                half_width: 0.55,
                            };
                            assert!(!leg.touches(&shape), "{name} at crane {block} at {t}");
                        }
                    }
                    let (x, z) = ((shape.x / 20.0) as i32, (shape.z / 20.0) as i32);
                    for near in (-1..=1).flat_map(|i| (-1..=1).map(move |j| (x + i, z + j))) {
                        for (other, known) in cells.get(&near).into_iter().flatten() {
                            assert!(
                                *other == index || !known.touches(&shape),
                                "{name} touches {} at {t} (day {number}): {shape:?} {known:?}",
                                fleet[*other].0
                            );
                        }
                    }
                    cells.entry((x, z)).or_default().push((index, shape));
                }
            }
        }
    }
}

// --- Planner ------------------------------------------------------------------------------

fn decision(from: f64, container: Option<&str>, accept: bool) -> Decision {
    Decision {
        from,
        container: container.map(Into::into),
        accept,
    }
}

/// The same day, but all suggestions are accepted.
fn planned(seed: u64) -> Arc<Simulated> {
    static DAYS: LazyLock<Mutex<HashMap<u64, Shared>>> = LazyLock::new(Mutex::default);
    let known = Arc::clone(DAYS.lock().unwrap().entry(seed).or_default());
    Arc::clone(known.get_or_init(|| {
        let yard = demo_yard(seed).unwrap();
        let day = simulate(
            &yard,
            seed,
            24,
            &[decision(0.0, None, true)],
            &LEARNED.model,
        );
        Arc::new((yard, day))
    }))
}

#[test]
fn planned_days_follow_the_stacking_rules() {
    for seed in [DEMO_SEED, 1] {
        let (yard, day) = &*planned(seed);
        replay(yard, day);
    }
}

/// These seeds were not used to choose the constants of the planner.
#[test]
fn the_planner_saves_extra_moves() {
    for seed in [DEMO_SEED, 11, 12] {
        let (without, with) = (day(seed, 24).1.tally(), planned(seed).1.tally());
        let per_fetch = |tally: &Tally| tally.extra_moves as f64 / tally.fetched as f64;
        assert!(
            per_fetch(&with) < 0.93 * per_fetch(&without),
            "seed {seed}: {} instead of {}",
            per_fetch(&with),
            per_fetch(&without)
        );
        assert!(with.in_the_way * 4 < without.in_the_way * 3, "seed {seed}");
        // It must not win by doing less.
        assert!(with.fetched * 100 > without.fetched * 98, "seed {seed}");
    }
}

/// Otherwise the comparison would measure other cargo and not the plan.
#[test]
fn both_plans_get_the_same_cargo() {
    let (without, with) = (day(DEMO_SEED, 24), planned(DEMO_SEED));
    let cargo = |day: &Day| -> HashMap<String, _> {
        let values = |a: &Arrival| (a.size, a.kind, a.weight_kg, a.departure, a.typical_hours);
        let list = day.arrivals.iter();
        list.map(|a| (a.id.as_str().to_owned(), values(a)))
            .collect()
    };
    let (without, with) = (cargo(&without.1), cargo(&with.1));
    let shared: Vec<_> = without.keys().filter(|id| with.contains_key(*id)).collect();
    // At the end of the day one plan can be a ship ahead.
    assert!(shared.len() * 10 > without.len() * 8);
    for id in shared {
        assert_eq!(without[id], with[id], "{id}");
    }
}

/// The app exchanges the day while it is shown, so nothing may change before the decision.
#[test]
fn a_decision_does_not_change_the_past() {
    let from = 5400.0;
    let before = day(DEMO_SEED, 2);
    let after = simulate(
        &before.0,
        DEMO_SEED,
        2,
        &[decision(from, None, true)],
        &LEARNED.model,
    );
    let past = |day: &Day| -> Vec<String> {
        let started = day.moves.iter().filter(|item| item.start() < from);
        started.map(|item| format!("{item:?}")).collect()
    };
    assert_eq!(past(&before.1), past(&after));
    let vehicles = |day: &Day| -> Vec<Vec<Point>> {
        let fleets = [
            &day.vehicles,
            &day.tractors,
            &day.quay_cranes,
            &day.block_cranes,
        ];
        let paths = fleets.into_iter().flatten().filter(|path| !path.is_empty());
        paths
            .map(|path| {
                (0..=54)
                    .map(|step| at(path, f64::from(step) * 100.0))
                    .collect()
            })
            .collect()
    };
    assert!(vehicles(&before.1) == vehicles(&after));
    let same = before.1.moves.len() == after.moves.len();
    let later = |day: &Day| format!("{:?}", day.moves);
    assert!(
        !same || later(&before.1) != later(&after),
        "nothing changed"
    );
}

#[test]
fn one_container_can_be_decided_alone() {
    let (yard, undecided) = &*day(DEMO_SEED, 2);
    let known = yard.containers().len();
    let suggestion = undecided.suggestions.iter().find(|s| s.at > 600.0).unwrap();
    let id = undecided.arrivals[suggestion.container - known].id.as_str();
    let slot_of = |day: &Day| {
        let index = day
            .arrivals
            .iter()
            .position(|a| a.id.as_str() == id)
            .unwrap()
            + known;
        let item = day
            .moves
            .iter()
            .find(|item| item.container == index)
            .unwrap();
        match item.to {
            Place::Yard { slot } => slot,
            other => panic!("not in the yard: {other:?}"),
        }
    };
    assert_eq!(slot_of(undecided), suggestion.simple.slot);
    let accepted = [decision(0.0, Some(id), true)];
    let day = simulate(yard, DEMO_SEED, 2, &accepted, &LEARNED.model);
    assert_eq!(slot_of(&day), suggestion.planned.slot);
    // The decision for one container is stronger than the one for all.
    let rejected = [
        decision(0.0, Some(id), false),
        decision(suggestion.at, None, true),
    ];
    let day = simulate(yard, DEMO_SEED, 2, &rejected, &LEARNED.model);
    assert_eq!(slot_of(&day), suggestion.simple.slot);
}

#[test]
fn suggestions_avoid_an_extra_move() {
    let (_, day) = &*day(DEMO_SEED, 24);
    assert!(day.suggestions.len() > 500);
    assert!(day.suggestions.is_sorted_by(|a, b| a.at <= b.at));
    for suggestion in &day.suggestions {
        assert!(suggestion.simple.risk > suggestion.planned.risk);
        assert!(suggestion.simple.below_leaves.is_some());
        assert_eq!(
            suggestion.planned.below_leaves.is_none(),
            suggestion.planned.risk == 0.0
        );
        assert!(!suggestion.accepted);
    }
}

/// The planner may only use forecasts. A day with learned times must be better than one with
/// the same average time for all, on days that were not used to choose any constant.
#[test]
fn learned_pickup_times_leave_fewer_containers_in_the_way() {
    let ways = [DEMO_SEED, 11, 12].map(|seed| {
        let all = [decision(0.0, None, true)];
        let (yard, learned) = &*planned(seed);
        let average = simulate(yard, seed, 24, &all, &UNLEARNED);
        (learned.tally().in_the_way, average.tally().in_the_way)
    });
    let learned: usize = ways.iter().map(|way| way.0).sum();
    let average: usize = ways.iter().map(|way| way.1).sum();
    assert!(learned * 100 < average * 97, "{ways:?}");
}

/// Everything the interface gets about an import container on a truck is a forecast.
#[test]
fn the_real_pickup_time_stays_hidden() {
    let demo = demo_day(DEMO_SEED, 2).unwrap();
    let views = &demo.start.containers;
    let unknown = views.iter().zip(&demo.day.departures);
    let unknown: Vec<_> = unknown
        .filter(|(view, _)| view.typical_hours.is_some())
        .collect();
    let shown = |view: &ContainerView| view.container.departs_in_hours;
    let exact = unknown.iter().filter(|(view, real)| shown(view) == **real);
    assert!(unknown.len() > 500);
    assert!(exact.count() * 20 < unknown.len());
    for (view, real) in views.iter().zip(&demo.day.departures) {
        assert!(view.typical_hours.is_some() || shown(view) == *real);
    }
}
