//! Simulates one day in the terminal.
//!
//! The result is a timetable: every move and every machine gets key frames with a time and a
//! position. The user interface only plays them back. Speeds are rounded, typical values. This
//! shows the flow of work, it does not replace a planning study.

mod landside;
mod roads;
pub mod traffic;

use crate::angle::Angle;
use std::cmp::Reverse;
use std::collections::BinaryHeap;

use serde::Serialize;

use crate::container::{Container, ContainerId, ContainerKind, ContainerSize, Departure};
use crate::fleet::{self, BERTHS, Berth, SHIP_TYPES, ShipClass, ShipType};
use crate::forecast::{Expected, Model};
use crate::geometry::{
    Geometry, LOAD_HEIGHT, Point, QUAY_LANE, TIER, TRACKS, TRANSFER_LANES, WAREHOUSE_DOORS,
};
use crate::journey::{Cargo, GOODS, Origin, PORTS, Record, STAGES, Stage, Trade};
use crate::layout::{BlockKind, Slot, TerminalLayout};
use crate::pickup::{self, Consignment};
use crate::planner::{self, Decision, Load, Position, Suggestion};
use crate::rng::{Rng, Topic};
use crate::stacks::Stacks;
use crate::warehouse::Warehouse;
use crate::yard::Yard;

use landside::{CustomsJob, RailJob, TruckJob};
use traffic::{Build, Route, Traffic};

const HOUR: f64 = 3600.0;
/// The planner calls a place better if the chance of an extra move is lower by this much.
const CLEARLY: f64 = 0.25;
/// Metres per second.
const GANTRY_SPEED: f64 = 3.0;
const QUAY_GANTRY_SPEED: f64 = 0.8;
const TROLLEY_SPEED: f64 = 2.0;
const QUAY_TROLLEY_SPEED: f64 = 2.8;
const HOIST_SPEED: f64 = 1.4;
const VEHICLE_SPEED: f64 = 6.0;
const SHIP_SPEED: f64 = 3.5;
/// Tugs push a ship sideways to the quay.
const TUG_SPEED: f64 = 0.7;
/// Shortest time between two jobs of a quay crane.
const CRANE_CYCLE: f64 = 180.0;
/// Seconds to lock or release a container.
const LOCK: f64 = 8.0;
/// Positions per block and size that stay free for extra moves.
const RESERVE: u32 = 20;
/// Ships pass each other in this channel, far enough from the ships at the quay.
const CHANNEL: f64 = -175.0;
const SEA: f64 = 1500.0;
/// Spreaders of the quay cranes are lifted to this height, above the highest cargo.
const QUAY_CRANE_HEIGHT: f64 = 34.0;
/// Serial numbers of containers that arrive with trucks, trains and ships.
const TRUCK_SERIALS: u32 = 500_000;
const TRAIN_SERIALS: u32 = 510_000;
const SHIP_SERIALS: u32 = 600_000;
/// More than any ship can carry on deck.
const LARGEST_CARGO: u32 = 3_000;
/// Angles around the vertical axis. A container in the yard has the heading `INLAND`.
const INLAND: f64 = 0.0;
const ALONG: f64 = std::f64::consts::FRAC_PI_2;
/// Time in seconds, position in metres and heading in radians.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Key {
    pub t: f64,
    pub at: Point,
    pub heading: f64,
}

impl Serialize for Key {
    /// Compact form `[t, x, y, z, heading]`, rounded to centimetres.
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let round = |value: f64, digits: f64| (value * digits).round() / digits;
        [
            round(self.t, 10.0),
            round(self.at.x, 100.0),
            round(self.at.y, 100.0),
            round(self.at.z, 100.0),
            round(self.heading, 1000.0),
        ]
        .serialize(serializer)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum MoveKind {
    /// Ship to yard.
    Import,
    /// Yard to ship.
    Export,
    /// Truck to yard.
    Delivery,
    /// Yard to truck.
    Pickup,
    /// Within a block, to reach a container below.
    Rehandle,
    /// To the X-ray tunnel or the inspection hall and back.
    Customs,
    /// Between yard and train.
    Rail,
    /// To the warehouse, and empty from there to the depot.
    Warehouse,
}

/// Where a container is while it does not move.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Place {
    Yard {
        slot: Slot,
    },
    /// Position relative to the ship.
    Ship {
        ship: usize,
        at: Point,
    },
    /// Position relative to the middle of the train.
    Train {
        train: usize,
        at: Point,
    },
    /// On a vehicle that waits at customs or at the warehouse.
    Area {
        at: Point,
        heading: f64,
    },
    /// Outside the terminal, on truck number `truck`.
    Truck {
        truck: usize,
    },
}

#[derive(Debug, Clone, Serialize)]
pub struct Move {
    pub kind: MoveKind,
    pub container: usize,
    pub from: Place,
    pub to: Place,
    /// Path of the container from the first lift to the last.
    pub keys: Vec<Key>,
}

impl Move {
    pub fn start(&self) -> f64 {
        self.keys[0].t
    }

    pub fn end(&self) -> f64 {
        self.keys[self.keys.len() - 1].t
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Ship {
    pub name: String,
    pub kind: ShipType,
    pub arrives: f64,
    pub berthed: f64,
    /// Missing if the ship is still at the quay at the end of the simulation.
    pub departs: Option<f64>,
    pub keys: Vec<Key>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Train {
    pub number: String,
    pub arrives: f64,
    pub halts: f64,
    pub departs: Option<f64>,
    /// Path of the middle of the train.
    pub keys: Vec<Key>,
}

/// A container that is not in the yard at the start of the day.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Arrival {
    pub id: ContainerId,
    pub size: ContainerSize,
    pub kind: ContainerKind,
    pub weight_kg: u32,
    pub departure: Departure,
    /// Expected departure, counted from the start of the day.
    pub departs_in_hours: u16,
    /// Hours in the yard that are typical for a container like this. Missing if it leaves at
    /// a planned time and nobody has to guess.
    pub typical_hours: Option<f64>,
    pub from: Place,
}

/// One simulated day. Container indexes count the yard first and the arrivals after it.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Day {
    /// Length in seconds.
    pub duration: f64,
    pub arrivals: Vec<Arrival>,
    pub ships: Vec<Ship>,
    pub ship_classes: Vec<ShipClass>,
    pub trains: Vec<Train>,
    /// Papers and steps of every container.
    pub cargo: Vec<Cargo>,
    /// Names of the steps, `cargo` refers to them by index.
    pub stages: [Stage; STAGES.len()],
    pub warehouse: Warehouse,
    /// Ordered by start time.
    pub moves: Vec<Move>,
    /// Path of the spreader. The crane frame follows it along its rails.
    pub quay_cranes: Vec<Vec<Key>>,
    pub block_cranes: Vec<Vec<Key>>,
    pub vehicles: Vec<Vec<Key>>,
    pub trucks: Vec<Vec<Key>>,
    /// Tractors inside the terminal, for customs, railway and warehouse.
    pub tractors: Vec<Vec<Key>>,
    pub rail_cranes: Vec<Vec<Key>>,
    /// New containers for which the planner knows a better position, ordered by time.
    pub suggestions: Vec<Suggestion>,
    /// Containers that stand on one with an earlier departure at the end of the day. Each of
    /// them causes an extra move later.
    pub in_the_way: usize,
    /// Real departures in hours, only to measure plans. The terminal does not know them.
    #[serde(skip)]
    pub departures: Vec<u16>,
}

/// Figures to compare two plans for the same day.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Tally {
    pub extra_moves: usize,
    /// Containers that left the yard, for example on a truck.
    pub fetched: usize,
    /// See `Day::in_the_way`.
    pub in_the_way: usize,
}

impl Day {
    pub fn tally(&self) -> Tally {
        let done = |item: &&Move| item.end() <= self.duration;
        let rehandle = |item: &&Move| item.kind == MoveKind::Rehandle;
        let from_yard = |item: &&Move| matches!(item.from, Place::Yard { .. });
        Tally {
            extra_moves: self.moves.iter().filter(done).filter(rehandle).count(),
            fetched: self
                .moves
                .iter()
                .filter(done)
                .filter(|item| from_yard(item) && !rehandle(item))
                .count(),
            in_the_way: self.in_the_way,
        }
    }
}

/// Something that starts the next job: a quay crane or an arriving truck.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Source {
    Crane { ship: usize, side: usize },
    Truck { index: usize },
    NextShip { berth: usize },
    Customs { container: usize },
    CustomsDone { index: usize },
    Door { door: usize },
    Unpacked { index: usize, door: usize },
    Train { track: usize },
    Rail { train: usize, side: usize },
}

#[derive(Debug, Clone, Copy)]
enum QuayJob {
    Unload { container: usize, cell: Point },
    Load { container: usize, cell: Point },
}

struct Crane {
    keys: Vec<Key>,
    /// The load is lifted to this height before the crane drives.
    travel: f64,
    gantry_on_x: bool,
    gantry_speed: f64,
    trolley_speed: f64,
}

impl Crane {
    fn new(
        at: Point,
        travel: f64,
        gantry_on_x: bool,
        gantry_speed: f64,
        trolley_speed: f64,
    ) -> Self {
        let keys = vec![Key {
            t: 0.0,
            at,
            heading: INLAND,
        }];
        Self {
            keys,
            travel,
            gantry_on_x,
            gantry_speed,
            trolley_speed,
        }
    }

    fn free(&self) -> f64 {
        self.keys[self.keys.len() - 1].t
    }

    fn position(&self) -> Point {
        self.keys[self.keys.len() - 1].at
    }

    fn drive_time(&self, from: Point, to: Point) -> f64 {
        let (dx, dz) = ((to.x - from.x).abs(), (to.z - from.z).abs());
        let (gantry, trolley) = if self.gantry_on_x { (dx, dz) } else { (dz, dx) };
        (gantry / self.gantry_speed).max(trolley / self.trolley_speed)
    }

    /// Lift, drive and lower. Returns the key frames after the starting point.
    fn path(&self, from: Point, to: Point, start: f64) -> Vec<Key> {
        let key = |t, at| Key {
            t,
            at,
            heading: INLAND,
        };
        let up = start + (self.travel - from.y).max(0.0) / HOIST_SPEED;
        let over = up + self.drive_time(from, to);
        let down = over + (self.travel - to.y).max(0.0) / HOIST_SPEED;
        let high = |p: Point| Point {
            y: self.travel,
            ..p
        };
        vec![key(up, high(from)), key(over, high(to)), key(down, to)]
    }

    /// Earliest time at which the empty spreader can be at `to`.
    fn reach(&self, to: Point, earliest: f64) -> f64 {
        let ready = self
            .path(self.position(), to, self.free())
            .last()
            .map_or(self.free(), |key| key.t);
        ready.max(earliest)
    }

    /// Moves the empty spreader so that it arrives at `to` exactly at `at`.
    fn approach(&mut self, to: Point, at: f64) {
        let from = self.position();
        let path = self.path(from, to, 0.0);
        let shift = at - path[path.len() - 1].t;
        self.wait_until(shift);
        self.keys.extend(path.into_iter().map(|key| Key {
            t: key.t + shift,
            ..key
        }));
    }

    fn wait_until(&mut self, t: f64) {
        let last = self.keys[self.keys.len() - 1];
        if t > last.t {
            self.keys.push(Key { t, ..last });
        }
    }

    /// Carries a load from the current position and returns its path. The load hangs above
    /// the target until `ready`, for example while a vehicle is still on its way.
    fn carry(&mut self, to: Point, heading: f64, ready: f64) -> Vec<Key> {
        let from = self.position();
        let start = self.free() + LOCK;
        self.wait_until(start);
        let mut path = self.path(from, to, start);
        let delay = ready - path[2].t;
        if delay > 0.0 {
            path[2].t += delay;
            path.insert(
                2,
                Key {
                    t: path[1].t + delay,
                    ..path[1]
                },
            );
        }
        self.keys.extend(path.iter().copied());
        let done = self.free() + LOCK;
        self.wait_until(done);
        let mut load = vec![Key {
            t: start,
            at: from,
            heading,
        }];
        load.extend(path.into_iter().map(|key| Key { heading, ..key }));
        load
    }
}

/// The path of a container on a vehicle. Containers look the same from both ends, so its
/// heading can differ from the vehicle by `turn`, half a turn or a whole one.
fn as_load(keys: &[Key], turn: f64) -> impl Iterator<Item = Key> + '_ {
    keys.iter().map(move |key| Key {
        at: Point {
            y: LOAD_HEIGHT,
            ..key.at
        },
        heading: key.heading + turn,
        ..*key
    })
}

/// A vehicle and its place in the list of its fleet.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Vehicle {
    Carrier(usize),
    Tractor(usize),
    Truck(usize),
}

impl Vehicle {
    const fn build(self) -> Build {
        match self {
            Self::Carrier(_) => Build::Carrier,
            Self::Tractor(_) | Self::Truck(_) => Build::Truck,
        }
    }

    /// One number for all fleets.
    const fn number(self) -> usize {
        match self {
            Self::Carrier(index) => index * 3,
            Self::Tractor(index) => index * 3 + 1,
            Self::Truck(index) => index * 3 + 2,
        }
    }
}

/// Where a container goes. The slot is fixed together with the block.
#[derive(Debug, Clone, Copy)]
struct Target {
    block: usize,
    lane: usize,
    slot: Slot,
}

struct Simulator<'a> {
    seed: u64,
    decisions: &'a [Decision],
    ids: Vec<ContainerId>,
    /// Real departure of every container. Only the world outside the terminal knows it.
    departures: Vec<u16>,
    /// What the terminal expects. Forecasts are renewed every hour.
    leaves: Vec<Expected>,
    typical: Vec<Option<f64>>,
    renewed: f64,
    model: &'a Model,
    /// Number of earlier visits, per berth and per track.
    ship_visits: [u64; BERTHS.len()],
    train_visits: [u64; TRACKS.len()],
    layout: TerminalLayout,
    geometry: Geometry,
    rng: Rng,
    duration: f64,
    stacks: Stacks,
    slots: Vec<Option<Slot>>,
    sizes: Vec<ContainerSize>,
    kinds: Vec<ContainerKind>,
    day: Day,
    quay_cranes: Vec<Crane>,
    block_cranes: Vec<Crane>,
    /// Time at which a transfer lane is free, per block, end and lane.
    lanes: Vec<[[f64; TRANSFER_LANES.len()]; 2]>,
    exports: Vec<usize>,
    /// Jobs of every crane at a ship.
    crane_jobs: Vec<Vec<Vec<QuayJob>>>,
    berths: Vec<usize>,
    cranes_done: Vec<usize>,
    /// Containers that leave with a ship.
    ship_loads: Vec<Vec<usize>>,
    /// Time at which the channel in front of the quay is free.
    channel: f64,
    records: Vec<Record>,
    gate_in: [f64; 3],
    scanner: f64,
    customs_bays: [f64; 8],
    customs_jobs: Vec<CustomsJob>,
    /// Tractors that wait with a container.
    busy_tractors: Vec<bool>,
    traffic: Traffic,
    /// Vehicle that uses a parking place in front of the yard.
    parked: Vec<Option<usize>>,
    /// Containers for the warehouse and for trains.
    unpack: Vec<usize>,
    rail_exits: Vec<usize>,
    rail_cranes: Vec<Crane>,
    rail_jobs: Vec<[Vec<RailJob>; landside::RAIL_CRANES]>,
    train_loads: Vec<Vec<usize>>,
    truck_jobs: Vec<TruckJob>,
    queue: BinaryHeap<Reverse<(u64, Source)>>,
}

const WATER_END: usize = 0;
const LAND_END: usize = 1;

/// Simulates `hours` hours, starting with the given yard. The same input gives the same day.
/// Different decisions give the same ships, trucks and trains, but other positions in the yard.
pub fn simulate(yard: &Yard, seed: u64, hours: u16, decisions: &[Decision], model: &Model) -> Day {
    let duration = f64::from(hours) * HOUR;
    let mut simulator = Simulator::new(yard, seed, duration, decisions, model);
    for (index, container) in yard.containers().iter().enumerate() {
        simulator.past(index, container);
    }
    simulator.plan_trucks(yard.containers());
    for (berth, info) in BERTHS.iter().enumerate() {
        simulator.schedule(info.first, Source::NextShip { berth });
    }
    for (index, track) in landside::TRACK_ORDER.into_iter().enumerate() {
        let early = index < landside::EARLY_TRAINS;
        let hour = if early { 0.0 } else { index as f64 * 1.5 };
        simulator.schedule(hour * HOUR, Source::Train { track });
    }
    for door in 0..WAREHOUSE_DOORS.len() {
        simulator.schedule(60.0 + door as f64 * 700.0, Source::Door { door });
    }
    simulator.run();
    simulator.finish()
}

impl<'a> Simulator<'a> {
    fn new(
        yard: &Yard,
        seed: u64,
        duration: f64,
        decisions: &'a [Decision],
        model: &'a Model,
    ) -> Self {
        let layout = yard.layout().clone();
        let geometry = Geometry::new(&layout);
        let mut stacks = Stacks::new(&layout);
        // The yard is ordered by tier within each stack.
        for (index, container) in yard.containers().iter().enumerate() {
            stacks.push(index, container.slot, container.size);
        }
        let mut exports: Vec<usize> = (0..yard.containers().len())
            .filter(|&i| {
                let c = &yard.containers()[i];
                c.departure == Departure::Ship && c.departs_in_hours <= 24
            })
            .collect();
        exports.sort_by_key(|&i| Reverse((yard.containers()[i].departs_in_hours, i)));

        // Every crane belongs to one part of its berth.
        let quay_cranes = BERTHS
            .iter()
            .flat_map(|berth| {
                let class = berth.class(0);
                class
                    .crane_bays
                    .iter()
                    .map(|bays| {
                        let at = Point {
                            x: berth.x + class.bays[bays.start],
                            y: QUAY_CRANE_HEIGHT,
                            z: QUAY_LANE,
                        };
                        Crane::new(
                            at,
                            QUAY_CRANE_HEIGHT,
                            true,
                            QUAY_GANTRY_SPEED,
                            QUAY_TROLLEY_SPEED,
                        )
                    })
                    .collect::<Vec<_>>()
            })
            .collect();
        let block_cranes = layout
            .blocks
            .iter()
            .zip(&geometry.block_centers)
            .enumerate()
            .map(|(i, (block, &x))| {
                let travel = f64::from(block.tiers) * TIER + 1.5;
                let share = 0.2 + 0.6 * (i as f64 * 0.37).fract();
                let z = geometry.yard_start + (geometry.yard_end - geometry.yard_start) * share;
                Crane::new(
                    Point { x, y: travel, z },
                    travel,
                    false,
                    GANTRY_SPEED,
                    TROLLEY_SPEED,
                )
            })
            .collect();
        let park = |x: f64, z: f64, heading: f64| {
            vec![Key {
                t: 0.0,
                at: Point { x, y: 0.0, z },
                heading,
            }]
        };
        let vehicles: Vec<Vec<Key>> = geometry
            .parking
            .iter()
            .map(|&x| park(x, geometry.parking_z, INLAND))
            .collect();
        let tractors: Vec<Vec<Key>> = geometry
            .depot
            .iter()
            .map(|&[x, z]| park(x, z, std::f64::consts::PI))
            .collect();
        let mut traffic = Traffic::default();
        for (index, keys) in vehicles.iter().enumerate() {
            traffic.stay(Vehicle::Carrier(index).number(), Build::Carrier, keys);
        }
        for (index, keys) in tractors.iter().enumerate() {
            traffic.stay(Vehicle::Tractor(index).number(), Build::Truck, keys);
        }
        let mut rng = Rng::new(seed ^ 0x5EA5_1DE0);
        let records: Vec<Record> = yard
            .containers()
            .iter()
            .map(|c| yard_record(&mut rng, c))
            .collect();
        let of = |departure| -> Vec<usize> {
            let mut list: Vec<usize> = (0..records.len())
                .filter(|&i| records[i].trade == Trade::Import && records[i].departure == departure)
                .collect();
            list.sort_by_key(|&i| (yard.containers()[i].departs_in_hours, i));
            list
        };
        let (rail_exits, unpack) = (of(Departure::Rail), of(Departure::Warehouse));
        let warehouse = Warehouse::new(&mut rng, GOODS, PORTS, duration);
        Self {
            seed,
            decisions,
            ids: yard.containers().iter().map(|c| c.id.clone()).collect(),
            departures: yard
                .containers()
                .iter()
                .map(|c| c.departs_in_hours)
                .collect(),
            leaves: yard
                .containers()
                .iter()
                .map(|c| Expected::planned(c.departs_in_hours))
                .collect(),
            typical: yard
                .containers()
                .iter()
                .map(|c| Some(model.typical(&c.pickup?.consignment)))
                .collect(),
            renewed: f64::NEG_INFINITY,
            model,
            ship_visits: [0; BERTHS.len()],
            train_visits: [0; TRACKS.len()],
            records,
            berths: Vec::new(),
            cranes_done: Vec::new(),
            ship_loads: Vec::new(),
            channel: 0.0,
            gate_in: [0.0; 3],
            scanner: 0.0,
            customs_bays: [0.0; 8],
            customs_jobs: Vec::new(),
            busy_tractors: vec![false; tractors.len()],
            traffic,
            parked: (0..vehicles.len()).map(Some).collect(),
            unpack,
            rail_exits,
            rail_cranes: Self::new_rail_cranes(),
            rail_jobs: Vec::new(),
            train_loads: Vec::new(),
            lanes: vec![[[0.0; TRANSFER_LANES.len()]; 2]; layout.blocks.len()],
            slots: yard.containers().iter().map(|c| Some(c.slot)).collect(),
            sizes: yard.containers().iter().map(|c| c.size).collect(),
            kinds: yard.containers().iter().map(|c| c.kind).collect(),
            rng,
            layout,
            geometry,
            duration,
            stacks,
            day: Day {
                duration,
                arrivals: Vec::new(),
                ships: Vec::new(),
                ship_classes: SHIP_TYPES.map(ShipType::class).into(),
                trains: Vec::new(),
                cargo: Vec::new(),
                stages: STAGES,
                warehouse,
                moves: Vec::new(),
                quay_cranes: Vec::new(),
                block_cranes: Vec::new(),
                vehicles,
                trucks: Vec::new(),
                tractors,
                rail_cranes: Vec::new(),
                suggestions: Vec::new(),
                in_the_way: 0,
                departures: Vec::new(),
            },
            quay_cranes,
            block_cranes,
            exports,
            crane_jobs: Vec::new(),
            truck_jobs: Vec::new(),
            queue: BinaryHeap::new(),
        }
    }

    fn schedule(&mut self, t: f64, source: Source) {
        // Milliseconds as an integer give a total order.
        self.queue
            .push(Reverse(((t.max(0.0) * 1000.0) as u64, source)));
    }

    fn run(&mut self) {
        while let Some(Reverse((millis, source))) = self.queue.pop() {
            let now = millis as f64 / 1000.0;
            self.traffic.clean(now);
            if now >= self.duration {
                continue;
            }
            self.renew_forecasts(now);
            match source {
                Source::NextShip { berth } => self.dock_ship(berth, now),
                Source::Crane { ship, side } => self.quay_job(ship, side, now),
                Source::Truck { index } => self.truck_job(index, now),
                Source::Customs { container } => self.customs_job(container, now),
                Source::CustomsDone { index } => self.customs_done(index, now),
                Source::Door { door } => self.warehouse_job(door, now),
                Source::Unpacked { index, door } => self.unpacked(index, door, now),
                Source::Train { track } => {
                    self.train_loads.push(Vec::new());
                    self.train(track, now);
                }
                Source::Rail { train, side } => self.rail_job(train, side, now),
            }
        }
    }

    fn finish(mut self) -> Day {
        self.day.in_the_way = (0..self.slots.len())
            .filter(|&container| {
                self.slots[container].is_some_and(|slot| {
                    let below = &self.stacks.stack(slot)[..usize::from(slot.tier)];
                    let own = self.departures[container];
                    below.iter().any(|&other| self.departures[other] < own)
                })
            })
            .count();
        self.day.departures = self.departures;
        self.day.quay_cranes = self.quay_cranes.into_iter().map(|c| c.keys).collect();
        self.day.block_cranes = self.block_cranes.into_iter().map(|c| c.keys).collect();
        self.day.rail_cranes = self.rail_cranes.into_iter().map(|c| c.keys).collect();
        self.day.cargo = self.records.into_iter().map(Record::finish).collect();
        self.day
            .moves
            .sort_by(|a, b| a.start().total_cmp(&b.start()));
        self.day
    }

    /// The longer a container waits, the more is known about its pickup.
    fn renew_forecasts(&mut self, now: f64) {
        let hour = (now / HOUR).floor();
        if hour <= self.renewed {
            return;
        }
        self.renewed = hour;
        for container in 0..self.leaves.len() {
            if self.slots[container].is_some() {
                self.renew_forecast(container, hour * HOUR);
            }
        }
    }

    fn renew_forecast(&mut self, container: usize, now: f64) {
        if let Some(typical) = self.typical[container] {
            let stored = self.records[container].time(Stage::Stored).unwrap_or(now);
            self.leaves[container] = self.model.expect(typical, stored / HOUR, now / HOUR);
        }
    }

    /// Random numbers for one container.
    fn numbers(&self, topic: Topic, container: usize) -> Rng {
        // The digits of the number, which is different for every container.
        let digits = self.ids[container].as_str().bytes();
        let key = digits.fold(0, |sum: u64, byte| {
            sum.wrapping_mul(43).wrapping_add(byte.into())
        });
        Rng::stream(self.seed, topic, key)
    }

    /// A container from outside. Its serial number depends on the ship, train or truck and not
    /// on the time, so it is the same in every plan.
    fn arrival(
        &mut self,
        rng: &mut Rng,
        serial: u32,
        departure: Departure,
        origin: Origin,
        from: Place,
    ) -> usize {
        let size = random_size(rng, 70);
        let kind = if rng.percent(10) {
            ContainerKind::Empty
        } else {
            ContainerKind::Standard
        };
        let trade = match (kind, departure, origin) {
            (ContainerKind::Empty, ..) => Trade::Empty,
            (_, Departure::Ship, Origin::Ship) => Trade::Transshipment,
            (_, Departure::Ship, _) => Trade::Export,
            _ => Trade::Import,
        };
        // Empty containers are not unpacked and do not take a train.
        let departure = match (trade, departure) {
            (Trade::Empty, Departure::Rail | Departure::Warehouse) => Departure::Truck,
            _ => departure,
        };
        let (goods, port) = (rng.range(0, GOODS - 1), rng.range(0, PORTS - 1));
        // Trucks for import containers come when the receiver wants, not at a planned time.
        let arrives = match from {
            Place::Ship { ship, .. } => self.day.ships[ship].berthed.max(0.0) / HOUR,
            _ => 0.0,
        };
        let pickup = (trade == Trade::Import && departure == Departure::Truck).then(|| {
            let consignment = pickup::consignment(rng, size, false);
            let hours = pickup::hours_until_pickup(rng, &consignment);
            (consignment, arrives + hours)
        });
        let (goods, port) = pickup.map_or((goods, port), |(Consignment { goods, port, .. }, _)| {
            (goods, port)
        });
        let mut record = Record::new(trade, origin, departure, goods, port);
        record.receiver = pickup.map(|(consignment, _)| consignment.receiver);
        self.records.push(record);
        let filed = -rng.seconds(6 * 3600, 60 * 3600);
        let index = self.records.len() - 1;
        self.records[index].mark(Stage::ExportFiled, filed);
        let id = ContainerId::new("KWHU", serial).expect("demo prefix and serial are valid");
        let weight_kg = if kind == ContainerKind::Empty {
            3_000
        } else {
            rng.range(50, 240) * 100
        };
        let planned = rng.range(25, 120) as u16;
        let typical_hours = pickup.map(|(consignment, _)| self.model.typical(&consignment));
        let expected = typical_hours.map_or(Expected::planned(planned), |typical| {
            self.model.expect(typical, arrives, arrives)
        });
        let departs_in_hours = expected.hour();
        self.ids.push(id.clone());
        self.leaves.push(expected);
        self.typical.push(typical_hours);
        self.departures
            .push(pickup.map_or(planned, |(_, hours)| hours as u16).max(25));
        self.day.arrivals.push(Arrival {
            id,
            size,
            kind,
            weight_kg,
            departure,
            departs_in_hours,
            typical_hours,
            from,
        });
        self.slots.push(None);
        self.sizes.push(size);
        self.kinds.push(kind);
        self.slots.len() - 1
    }

    // --- Ships ----------------------------------------------------------------------------

    fn dock_ship(&mut self, berth: usize, now: f64) {
        let ship = self.day.ships.len();
        let place = BERTHS[berth];
        let visit = self.ship_visits[berth] as usize;
        self.ship_visits[berth] += 1;
        let class = place.class(visit);
        let planned = if visit == 0 { place.first } else { now };
        // Ships that are already there have used the channel before the day began.
        let arrives = if planned < 0.0 {
            planned
        } else {
            planned.max(self.channel)
        };
        let (x, z) = (place.x, class.berth_z());
        let mut keys = vec![ship_key(arrives, -SEA, CHANNEL)];
        for (px, pz, speed) in [
            (x - 140.0, CHANNEL, SHIP_SPEED),
            (x, CHANNEL, SHIP_SPEED / 3.0),
            (x, z - 8.0, TUG_SPEED),
            (x, z, TUG_SPEED / 3.0),
        ] {
            keys.push(sail(keys[keys.len() - 1], px, pz, speed));
        }
        let berthed = keys[keys.len() - 1].t;
        self.channel = self.channel.max(berthed + 60.0);
        // Berths with ships of the same type take turns with the names.
        let same = |other: &&Berth| other.ships == place.ships;
        let shared = BERTHS.iter().filter(same).count();
        let before = BERTHS[..berth].iter().filter(same).count();
        let names = class.kind.names();
        let name = names[(visit * shared + before) % names.len()].into();
        self.day.ships.push(Ship {
            name,
            kind: class.kind,
            arrives,
            berthed,
            departs: None,
            keys,
        });
        self.berths.push(berth);
        self.cranes_done.push(0);
        self.ship_loads.push(Vec::new());
        let call = visit * BERTHS.len() + berth;
        let jobs = self.load_plan(ship, &class, call);
        let cranes = jobs.len();
        self.crane_jobs.push(jobs);
        for side in 0..cranes {
            self.schedule(berthed + 60.0, Source::Crane { ship, side });
        }
    }

    /// Creates the cargo and splits the work: every crane has its own bays. It empties a bay
    /// from top to bottom and then loads it from bottom to top.
    fn load_plan(&mut self, ship: usize, class: &ShipClass, call: usize) -> Vec<Vec<QuayJob>> {
        let mut rng = Rng::stream(self.seed, Topic::ShipCargo, call as u64);
        let mut serial = SHIP_SERIALS + call as u32 * LARGEST_CARGO;
        let (arrives, berthed) = (self.day.ships[ship].arrives, self.day.ships[ship].berthed);
        let mut jobs = vec![Vec::new(); class.crane_bays.len()];
        let mut bays_left: usize = class.crane_bays.iter().map(|r| r.len()).sum();
        let mut exports = self.exports.len().min(class.exports as usize);
        for bay in 0..class.bays.len() {
            let side = class.crane_bays.iter().position(|r| r.contains(&bay));
            let limit = class.tiers[bay] as u32;
            // The lower layers stay on board for the next port.
            let fixed = rng.range(limit / 2, limit - 2) as usize;
            let mut free = Vec::new();
            let mut unload = Vec::new();
            for tier in 0..(fixed + 2) {
                for row in 0..class.rows[bay] {
                    let cell = class.cell(bay, row, tier);
                    let supported = tier == 0 || !free.contains(&(tier - 1, row));
                    let filled = tier < fixed || (supported && rng.percent(48));
                    if !filled {
                        free.push((tier, row));
                        continue;
                    }
                    let place = Place::Ship { ship, at: cell };
                    let stays = tier < fixed || side.is_none();
                    let departure = match rng.range(1, 100) {
                        1..=60 => Departure::Truck,
                        61..=80 => Departure::Rail,
                        81..=86 => Departure::Warehouse,
                        _ => Departure::Ship,
                    };
                    let container = self.arrival(&mut rng, serial, departure, Origin::Ship, place);
                    serial += 1;
                    let days = f64::from(rng.range(12, 34));
                    self.records[container].mark(Stage::Announced, arrives - days * 24.0 * HOUR);
                    if stays {
                        // Goods for other ports travel in long containers, so the bays look full.
                        self.sizes[container] = ContainerSize::Forty;
                        if let Some(own) = self.day.arrivals.last_mut() {
                            own.size = ContainerSize::Forty;
                        }
                        self.records[container].trade = Trade::Through;
                        self.ship_loads[ship].push(container);
                        self.records[container].mark(Stage::StaysOnBoard, berthed);
                    } else {
                        unload.push((tier, row, QuayJob::Unload { container, cell }));
                    }
                }
            }
            let Some(side) = side else { continue };
            unload.sort_by_key(|&(tier, row, _)| (Reverse(tier), row));
            free.extend(unload.iter().map(|&(tier, row, _)| (tier, row)));
            free.sort_unstable();
            jobs[side].extend(unload.into_iter().map(|(_, _, job)| job));
            let share = exports.div_ceil(bays_left).min(free.len());
            bays_left -= 1;
            for &(tier, row) in free.iter().take(share) {
                let Some(container) = self.exports.pop() else {
                    break;
                };
                let cell = class.cell(bay, row, tier);
                self.records[container].mark(Stage::Planned, arrives - 1800.0);
                jobs[side].push(QuayJob::Load { container, cell });
                exports -= 1;
            }
        }
        for list in &mut jobs {
            list.reverse();
        }
        jobs
    }

    fn quay_job(&mut self, ship: usize, side: usize, now: f64) {
        let Some(job) = self.crane_jobs[ship][side].pop() else {
            self.crane_done(ship, side, now);
            return;
        };
        let crane = fleet::first_crane(self.berths[ship]) + side;
        match job {
            QuayJob::Unload { container, cell } => self.unload(ship, crane, container, cell, now),
            QuayJob::Load { container, cell } => self.load(ship, crane, container, cell, now),
        }
        // The yard prepares the next export container while the quay crane still works.
        let lead = match self.crane_jobs[ship][side].last() {
            Some(QuayJob::Load { .. }) => 240.0,
            _ => 0.0,
        };
        let next = (self.quay_cranes[crane].free() - lead).max(now + CRANE_CYCLE);
        self.schedule(next, Source::Crane { ship, side });
    }

    fn crane_done(&mut self, ship: usize, side: usize, now: f64) {
        let berth = self.berths[ship];
        let first = fleet::first_crane(berth);
        let crane = &mut self.quay_cranes[first + side];
        // Lift the spreader out of the way, so the ship can leave.
        let clear = Point {
            y: crane.travel,
            z: QUAY_LANE,
            ..crane.position()
        };
        let at = crane.reach(clear, now);
        crane.approach(clear, at);
        self.cranes_done[ship] += 1;
        if self.cranes_done[ship] < self.crane_jobs[ship].len() {
            return;
        }
        let cranes = &self.quay_cranes[first..first + self.crane_jobs[ship].len()];
        let ready = cranes.iter().map(Crane::free).fold(at, f64::max);
        // All containers and papers are on board, then the channel has to be free.
        let departs = (ready + 300.0).max(self.channel);
        for container in std::mem::take(&mut self.ship_loads[ship]) {
            self.records[container].mark(Stage::Sailed, departs);
        }
        let info = &mut self.day.ships[ship];
        info.departs = Some(departs);
        let last = info.keys[info.keys.len() - 1];
        info.keys.push(Key { t: departs, ..last });
        for (x, z, speed) in [
            (last.at.x, last.at.z - 8.0, TUG_SPEED / 3.0),
            (last.at.x, CHANNEL, TUG_SPEED),
            // Stern first to the north. The Süderelbe is too narrow to turn or to go on.
            (last.at.x - 120.0, CHANNEL, SHIP_SPEED / 3.0),
            (-SEA, CHANNEL, SHIP_SPEED),
        ] {
            let before = info.keys[info.keys.len() - 1];
            info.keys.push(sail(before, x, z, speed));
        }
        self.channel = info.keys[info.keys.len() - 1].t;
        let call = self.ship_visits[berth] * BERTHS.len() as u64 + berth as u64;
        let pause = Rng::stream(self.seed, Topic::ShipPause, call).seconds(3600, 9000);
        self.schedule(departs + pause, Source::NextShip { berth });
    }

    /// Ship, quay crane, vehicle, block crane, yard.
    fn unload(&mut self, ship: usize, crane: usize, container: usize, cell: Point, now: f64) {
        let berth = self.day.ships[ship].keys[4].at;
        let at_ship = Point {
            x: berth.x + cell.x,
            y: cell.y,
            z: berth.z + cell.z,
        };
        // Nothing may start before `now`, because the plan can still change until then.
        let earliest = now.max(self.day.ships[ship].berthed);
        let pick = self.quay_cranes[crane].reach(at_ship, earliest);
        self.quay_cranes[crane].approach(at_ship, pick);
        let under_crane = Point {
            y: LOAD_HEIGHT,
            z: QUAY_LANE,
            ..at_ship
        };
        let vehicle = self.nearest_vehicle(under_crane.x, pick);
        // Arrive while the crane carries the container, not while it serves someone else.
        let drive = self.drive_to_quay(vehicle, under_crane.x, now, pick + 20.0);
        let waiting = drive[drive.len() - 1];
        let target = self.choose_target(WATER_END, container, under_crane.x, now);
        let Target { block, lane, .. } = target;
        let to = self.transfer_point(block, lane, WATER_END);
        let route = roads::quay_to_yard(under_crane.x, (to.x, to.z));
        let turn = half_turns(&traffic::follow(Build::Carrier, waiting, &route));
        let mut keys =
            self.quay_cranes[crane].carry(under_crane, waiting.heading + turn, waiting.t);
        let leave = self.quay_cranes[crane].free();
        self.records[container].mark(Stage::Discharged, leave);
        self.records[container].mark(Stage::Checked, leave);

        let ride = self.travel(Vehicle::Carrier(vehicle), &route, leave);
        keys.extend(as_load(&ride, turn));
        let (lifted, place) = self.store(container, target, WATER_END, &mut keys);
        self.lanes[block][WATER_END][lane] = self.park(vehicle, lifted);
        let from = Place::Ship { ship, at: cell };
        self.push_move(MoveKind::Import, container, from, place, keys);
    }

    /// Yard, block crane, vehicle, quay crane, ship.
    fn load(&mut self, ship: usize, crane: usize, container: usize, cell: Point, now: f64) {
        let Some(slot) = self.slots[container] else {
            return;
        };
        let block = usize::from(slot.block);
        self.clear_above(slot, now);
        let lane = self.free_lane(block, WATER_END);
        let vehicle = self.nearest_vehicle(self.geometry.block_centers[block], now);
        let stand = self.transfer_point(block, lane, WATER_END).x;
        let drive = self.drive_to_yard(vehicle, stand, now);
        let ready = drive[drive.len() - 1];
        let turn = half_turns(&[ready]);
        let mut keys = self.retrieve(container, slot, lane, WATER_END, now, ready.t);
        let loaded = self.block_cranes[block].free().max(ready.t);

        let berth = self.day.ships[ship].keys[4].at;
        let x = berth.x + cell.x;
        let ride = self.drive_to_quay(vehicle, x, loaded, loaded);
        self.lanes[block][WATER_END][lane] = ride[0].t + 5.0;
        keys.extend(as_load(&ride, turn));
        let under_crane = Point {
            x,
            y: LOAD_HEIGHT,
            z: QUAY_LANE,
        };
        let arrival = ride[ride.len() - 1];
        let pick = self.quay_cranes[crane].reach(under_crane, arrival.t);
        self.quay_cranes[crane].approach(under_crane, pick);
        let target = Point {
            x,
            y: cell.y,
            z: berth.z + cell.z,
        };
        let path = self.quay_cranes[crane].carry(target, arrival.heading + turn, 0.0);
        self.park(vehicle, path[0].t + 5.0);
        keys.extend(path);
        self.records[container].mark(Stage::Loaded, keys[keys.len() - 1].t);
        self.ship_loads[ship].push(container);
        let to = Place::Ship { ship, at: cell };
        self.push_move(MoveKind::Export, container, Place::Yard { slot }, to, keys);
    }

    // --- Vehicles -------------------------------------------------------------------------

    fn path_of(&mut self, vehicle: Vehicle) -> &mut Vec<Key> {
        match vehicle {
            Vehicle::Carrier(index) => &mut self.day.vehicles[index],
            Vehicle::Tractor(index) => &mut self.day.tractors[index],
            Vehicle::Truck(index) => &mut self.day.trucks[index],
        }
    }

    /// Drives as soon as the way is free, but not before `earliest`. Returns the trip from its
    /// departure to its end.
    fn travel(&mut self, vehicle: Vehicle, route: &Route, earliest: f64) -> Vec<Key> {
        let path = self.path_of(vehicle);
        let last = path[path.len() - 1];
        let start = Key {
            t: last.t.max(earliest),
            ..last
        };
        let trip = self
            .traffic
            .plan(vehicle.number(), vehicle.build(), start, route);
        let path = self.path_of(vehicle);
        path.extend(&trip[usize::from(trip[0].t <= last.t)..]);
        trip
    }

    fn vehicle_last(&self, vehicle: usize) -> Key {
        let keys = &self.day.vehicles[vehicle];
        keys[keys.len() - 1]
    }

    fn nearest_vehicle(&self, x: f64, wanted: f64) -> usize {
        let cost = |vehicle: usize| {
            let last = self.vehicle_last(vehicle);
            let arrival = last.t.max(0.0) + 40.0 + (last.at.x - x).abs() / VEHICLE_SPEED;
            // Vehicles that are ready in time count by distance, others by their delay.
            (arrival - wanted).max(0.0) * 10.0 + (last.at.x - x).abs()
        };
        (0..self.day.vehicles.len())
            .min_by(|&a, &b| cost(a).total_cmp(&cost(b)))
            .unwrap_or(0)
    }

    /// From the yard to the lane behind the quay cranes, there not much earlier than `wanted`.
    fn drive_to_quay(&mut self, vehicle: usize, x: f64, now: f64, wanted: f64) -> Vec<Key> {
        self.free_parking(vehicle);
        let last = self.vehicle_last(vehicle);
        let route = roads::quay_to_yard(x, (last.at.x, last.at.z)).reversed();
        let trip = traffic::follow(Build::Carrier, last, &route);
        let duration = trip[trip.len() - 1].t - last.t;
        self.travel(
            Vehicle::Carrier(vehicle),
            &route,
            now.max(wanted - duration),
        )
    }

    /// From a parking place to a lane of a block.
    fn drive_to_yard(&mut self, vehicle: usize, x: f64, now: f64) -> Vec<Key> {
        self.free_parking(vehicle);
        let from = self.vehicle_last(vehicle).at;
        let route = roads::yard_to_yard((from.x, from.z), (x, self.geometry.waterside));
        self.travel(Vehicle::Carrier(vehicle), &route, now)
    }

    fn free_parking(&mut self, vehicle: usize) {
        for place in &mut self.parked {
            if *place == Some(vehicle) {
                *place = None;
            }
        }
    }

    /// Makes room for the next vehicle and waits at the nearest free place. Returns the time
    /// of the departure.
    fn park(&mut self, vehicle: usize, t: f64) -> f64 {
        let last = self.vehicle_last(vehicle);
        let way = |place: usize| (self.geometry.parking[place] - last.at.x).abs();
        let place = (0..self.parked.len())
            .filter(|&place| self.parked[place].is_none())
            .min_by(|&a, &b| way(a).total_cmp(&way(b)))
            .expect("there is a parking place for every vehicle");
        self.parked[place] = Some(vehicle);
        let to = (self.geometry.parking[place], self.geometry.parking_z);
        let route = if last.at.z > QUAY_LANE + 1.0 {
            roads::yard_to_yard((last.at.x, last.at.z), to)
        } else {
            roads::quay_to_yard(last.at.x, to)
        };
        self.travel(Vehicle::Carrier(vehicle), &route, t)[0].t
    }

    // --- Yard -----------------------------------------------------------------------------

    fn free_lane(&self, block: usize, end: usize) -> usize {
        let lanes = &self.lanes[block][end];
        (0..lanes.len())
            .min_by(|&a, &b| lanes[a].total_cmp(&lanes[b]))
            .unwrap_or(0)
    }

    /// A container of one size also takes space from the other size, so both need a reserve.
    fn has_space(&self, block: usize) -> bool {
        [ContainerSize::Twenty, ContainerSize::Forty]
            .into_iter()
            .all(|size| self.stacks.space(block as u16, size, &self.sizes) > RESERVE)
    }

    /// The depot, as long as it has space.
    fn depot(&self) -> Option<usize> {
        self.layout
            .blocks
            .iter()
            .position(|b| b.kind == BlockKind::Depot)
            .filter(|&block| self.has_space(block))
    }

    /// Blocks where a container may go. Empty containers go to the depot.
    fn blocks_for(&self, container: usize) -> Vec<usize> {
        if self.records[container].trade == Trade::Empty
            && let Some(depot) = self.depot()
        {
            return vec![depot];
        }
        (0..self.layout.blocks.len())
            .filter(|&block| self.layout.blocks[block].kind == BlockKind::Storage)
            .filter(|&block| self.has_space(block))
            .collect()
    }

    /// Finds the place for a container that comes to one end of the yard. The simple rule takes
    /// the block whose crane is free first. The planner also looks at the departures.
    fn choose_target(&mut self, end: usize, container: usize, x: f64, now: f64) -> Target {
        let blocks = self.blocks_for(container);
        self.target_in(&blocks, end, container, x, now)
    }

    fn target_in(
        &mut self,
        blocks: &[usize],
        end: usize,
        container: usize,
        x: f64,
        now: f64,
    ) -> Target {
        self.renew_forecast(container, now);
        let busy = |block: usize| {
            let full = self.stacks.fill(block as u16);
            let way = (self.geometry.block_centers[block] - x).abs();
            // A half-full block is as good as a crane that is free half an hour earlier.
            (self.block_cranes[block].free(), full * 3600.0 + way)
        };
        let simple_loss = |block: usize| {
            let (free, rest) = busy(block);
            free + rest
        };
        let near = |block: usize| {
            if end == WATER_END {
                0
            } else {
                self.layout.blocks[block].bays
            }
        };
        let load = self.load_of(container, now);
        let block = blocks
            .iter()
            .copied()
            .min_by(|&a, &b| simple_loss(a).total_cmp(&simple_loss(b)))
            .unwrap_or(0);
        let simple = self
            .stacks
            .simple_slot(
                block as u16,
                near(block),
                load.size,
                load.kind,
                None,
                &self.sizes,
            )
            .expect("only blocks with space are allowed");
        let planned = blocks
            .iter()
            .filter_map(|&block| {
                let (loss, slot) = self.plan_slot(block, near(block), load, None)?;
                let (free, rest) = busy(block);
                Some((free.max(now) + rest + loss, slot))
            })
            .min_by(|a, b| a.0.total_cmp(&b.0))
            .map_or(simple, |(_, slot)| slot);

        let accepted = self.follows_planner(container, now);
        let position = |slot: Slot| {
            let stack = self.stacks.stack(slot);
            let risk = planner::risk(load, stack, &self.leaves);
            Position {
                slot,
                below_leaves: planner::first_departure(stack, &self.leaves)
                    .map(|first| first.round() as u16),
                risk: (risk * 100.0).round() / 100.0,
            }
        };
        let (planned, simple) = (position(planned), position(simple));
        if simple.risk - planned.risk >= CLEARLY {
            self.day.suggestions.push(Suggestion {
                container,
                at: now,
                leaves: load.leaves.hour(),
                planned,
                simple,
                accepted,
            });
        }
        let slot = if accepted { planned } else { simple }.slot;
        let block = usize::from(slot.block);
        Target {
            block,
            lane: self.free_lane(block, end),
            slot,
        }
    }

    fn load_of(&self, container: usize, now: f64) -> Load {
        Load {
            size: self.sizes[container],
            kind: self.kinds[container],
            leaves: self.leaves[container],
            now: now / HOUR,
        }
    }

    fn follows_planner(&self, container: usize, now: f64) -> bool {
        planner::is_accepted(self.decisions, self.ids[container].as_str(), now)
    }

    fn plan_slot(
        &self,
        block: usize,
        near_bay: u16,
        load: Load,
        avoid: Option<Slot>,
    ) -> Option<(f64, Slot)> {
        planner::best_slot(
            &self.stacks,
            block as u16,
            near_bay,
            load,
            avoid,
            &self.sizes,
            &self.leaves,
        )
    }

    /// New place in the same block for a container that is in the way.
    fn slot_beside(&self, container: usize, from: Slot, avoid: Slot, now: f64) -> Option<Slot> {
        let load = self.load_of(container, now);
        if self.follows_planner(container, now) {
            let found = self.plan_slot(usize::from(from.block), from.bay, load, Some(avoid));
            return found.map(|(_, slot)| slot);
        }
        self.stacks.simple_slot(
            from.block,
            from.bay,
            load.size,
            load.kind,
            Some(avoid),
            &self.sizes,
        )
    }

    fn transfer_point(&self, block: usize, lane: usize, end: usize) -> Point {
        Point {
            x: self.geometry.block_centers[block] + TRANSFER_LANES[lane],
            y: LOAD_HEIGHT,
            z: if end == WATER_END {
                self.geometry.waterside
            } else {
                self.geometry.landside
            },
        }
    }

    /// Block crane: vehicle to yard. Adds to `keys` and returns the pick-up time and the place.
    fn store(
        &mut self,
        container: usize,
        Target { block, lane, slot }: Target,
        end: usize,
        keys: &mut Vec<Key>,
    ) -> (f64, Place) {
        let size = self.sizes[container];
        let from = self.transfer_point(block, lane, end);
        let earliest = keys[keys.len() - 1].t;
        let pick = self.block_cranes[block].reach(from, earliest);
        self.block_cranes[block].approach(from, pick);
        let target = self.geometry.slot(&self.layout, slot, size);
        let path = self.block_cranes[block].carry(target, INLAND, 0.0);
        let lifted = path[1].t;
        keys.extend(path);
        self.stacks.push(container, slot, size);
        self.slots[container] = Some(slot);
        if self.records[container].time(Stage::Stored).is_none() {
            self.start_papers(container, keys[keys.len() - 1].t);
        }
        (lifted, Place::Yard { slot })
    }

    /// Block crane: yard to a vehicle that is ready at `ready`.
    fn retrieve(
        &mut self,
        container: usize,
        slot: Slot,
        lane: usize,
        end: usize,
        now: f64,
        ready: f64,
    ) -> Vec<Key> {
        let size = self.sizes[container];
        let block = usize::from(slot.block);
        let from = self.geometry.slot(&self.layout, slot, size);
        let to = self.transfer_point(block, lane, end);
        let crane = &mut self.block_cranes[block];
        let carry_time = crane.path(from, to, 0.0)[2].t + LOCK;
        let pick = crane.reach(from, (ready - carry_time).max(now));
        crane.approach(from, pick);
        let path = crane.carry(to, INLAND, 0.0);
        self.stacks.pop(slot, size);
        self.slots[container] = None;
        path
    }

    /// Moves everything above `slot` to other stacks of the block. These are the extra moves
    /// that good planning avoids.
    fn clear_above(&mut self, slot: Slot, now: f64) {
        loop {
            let stack = self.stacks.stack(slot);
            if stack.len() <= usize::from(slot.tier) + 1 {
                return;
            }
            let container = stack[stack.len() - 1];
            let from_slot = self.slots[container].expect("containers in a stack have a slot");
            let size = self.sizes[container];
            let block = usize::from(slot.block);
            let to_slot = self
                .slot_beside(container, from_slot, slot, now)
                .expect("a block always keeps space for extra moves");
            let from = self.geometry.slot(&self.layout, from_slot, size);
            let to = self.geometry.slot(&self.layout, to_slot, size);
            let crane = &mut self.block_cranes[block];
            let pick = crane.reach(from, now);
            crane.approach(from, pick);
            let keys = crane.carry(to, INLAND, 0.0);
            self.stacks.pop(from_slot, size);
            self.stacks.push(container, to_slot, size);
            self.slots[container] = Some(to_slot);
            self.push_move(
                MoveKind::Rehandle,
                container,
                Place::Yard { slot: from_slot },
                Place::Yard { slot: to_slot },
                keys,
            );
        }
    }

    fn push_move(
        &mut self,
        kind: MoveKind,
        container: usize,
        from: Place,
        to: Place,
        mut keys: Vec<Key>,
    ) {
        keys.dedup();
        self.day.moves.push(Move {
            kind,
            container,
            from,
            to,
            keys,
        });
    }
}

fn random_size(rng: &mut Rng, forty: u32) -> ContainerSize {
    if rng.percent(forty) {
        ContainerSize::Forty
    } else {
        ContainerSize::Twenty
    }
}

/// Invents where a container of the yard comes from.
fn yard_record(rng: &mut Rng, container: &Container) -> Record {
    let trade = match (container.kind, container.departure) {
        (ContainerKind::Empty, _) => Trade::Empty,
        (_, Departure::Ship) if rng.percent(40) => Trade::Transshipment,
        (_, Departure::Ship) => Trade::Export,
        _ => Trade::Import,
    };
    let origin = match trade {
        Trade::Import | Trade::Transshipment | Trade::Through => Origin::Ship,
        Trade::Export if rng.percent(35) => Origin::Rail,
        Trade::Export | Trade::Empty => Origin::Truck,
    };
    let (goods, port) = (rng.range(0, GOODS - 1), rng.range(0, PORTS - 1));
    let Some(waiting) = container.pickup else {
        return Record::new(trade, origin, container.departure, goods, port);
    };
    let Consignment { goods, port, .. } = waiting.consignment;
    let mut record = Record::new(trade, origin, container.departure, goods, port);
    record.receiver = Some(waiting.consignment.receiver);
    record
}

fn ship_key(t: f64, x: f64, z: f64) -> Key {
    Key {
        t,
        at: Point { x, y: 0.0, z },
        heading: ALONG,
    }
}

fn sail(from: Key, x: f64, z: f64, speed: f64) -> Key {
    let way = (x - from.at.x).distance(z - from.at.z);
    ship_key(from.t + way / speed, x, z)
}

/// Turn between a vehicle and its load, so that the container has the heading of the yard at
/// the end of the trip.
fn half_turns(trip: &[Key]) -> f64 {
    let heading = trip[trip.len() - 1].heading;
    -(heading / std::f64::consts::PI).round() * std::f64::consts::PI
}
