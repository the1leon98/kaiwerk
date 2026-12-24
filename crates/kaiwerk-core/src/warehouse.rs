//! The warehouse in which containers are unpacked. Driverless forklifts bring the pallets of a
//! container to the racks and later to the doors on the other side.

use std::f64::consts::PI;

use serde::Serialize;

use crate::geometry::{Point, WAREHOUSE, WAREHOUSE_DOORS};
use crate::rng::Rng;
use crate::simulation::Key;
use crate::simulation::traffic::{Build, Route, Traffic, follow};

/// Racks stand along `z`. Both sides of a rack can be reached from their own aisle.
const RACKS: usize = 13;
const RACK_PITCH: f64 = 8.1;
const FIRST_RACK: f64 = WAREHOUSE[0] + 8.5;
const FIRST_COLUMN: f64 = WAREHOUSE[2] + 12.0;
const COLUMN: f64 = 1.5;
pub const LEVELS: usize = 4;
const LEVEL: f64 = 2.1;
/// Every goods lot has its own columns next to each other.
const LOT_COLUMNS: usize = 5;
const LOTS_PER_SIDE: usize = 8;
const SPACES: usize = RACKS * 2 * LOTS_PER_SIDE;
/// Forklifts that bring goods to the doors at the back.
const OUT_FORKLIFTS: usize = 4;
/// Metres per second when driving, and when the forks go below a pallet or rise.
const SPEED: f64 = 2.8;
const SLOW: f64 = 0.7;
const LIFT: f64 = 0.6;
/// Distance from the front axle of a forklift to the middle of a pallet on its forks.
const FORKS: f64 = 1.38;
/// Height of the forks when driving, and above a shelf when a pallet goes in or out.
const LOW: f64 = 0.15;
const ABOVE: f64 = 0.12;

/// One side of the hall: its doors and the lanes between the doors and the racks.
struct Side {
    /// Direction from the doors to the racks along `z`.
    ahead: f64,
    /// Where a forklift waits, and where it takes or leaves a pallet in the door.
    rest: f64,
    door: f64,
    /// Lane to the racks and lane back to the doors.
    lane_in: f64,
    lane_out: f64,
}

const ARRIVALS: Side = Side {
    ahead: -1.0,
    rest: WAREHOUSE[3] - 8.5,
    door: WAREHOUSE[3] + 1.5,
    lane_in: WAREHOUSE[3] - 25.0,
    lane_out: WAREHOUSE[3] - 19.0,
};
const EXITS: Side = Side {
    ahead: 1.0,
    rest: WAREHOUSE[2] - 1.4,
    door: WAREHOUSE[2] - 1.4,
    lane_in: WAREHOUSE[2] + 3.5,
    lane_out: WAREHOUSE[2] + 6.5,
};

/// Sizes the user interface needs to draw the racks.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Racks {
    pub count: usize,
    pub first: f64,
    pub pitch: f64,
    pub start: f64,
    pub column: f64,
    pub columns: usize,
    pub levels: usize,
    pub level: f64,
}

/// Goods of one receiver, up to 20 pallets.
#[derive(Debug, Clone, Serialize)]
pub struct Lot {
    pub goods: u32,
    pub port: u32,
    pub pallets: usize,
    /// Container that brought the goods today.
    pub container: Option<usize>,
    /// Hours since the arrival at the start of the day, zero for goods of today.
    pub age: u32,
    /// Position of every pallet in its rack: x, y and z.
    pub at: Vec<[f64; 3]>,
}

/// One pallet on a forklift.
#[derive(Debug, Clone, Copy, Serialize)]
pub struct Carry {
    pub lot: usize,
    pub pallet: usize,
    pub forklift: usize,
    pub pick: f64,
    pub drop: f64,
    /// True for goods that leave the warehouse.
    pub out: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct Warehouse {
    pub racks: Racks,
    pub lots: Vec<Lot>,
    pub carries: Vec<Carry>,
    pub forklifts: Vec<Vec<Key>>,
    /// Lot spaces that are empty.
    #[serde(skip)]
    free: Vec<usize>,
    #[serde(skip)]
    traffic: Traffic,
}

/// Part of a day of one forklift, before it is known when its way is free.
struct Trip {
    keys: Vec<Key>,
}

impl Trip {
    fn last(&self) -> Key {
        self.keys[self.keys.len() - 1]
    }

    fn drive(&mut self, speed: f64, parts: Vec<Vec<(f64, f64)>>) {
        let from = self.last();
        let mut route = Route::new(parts);
        route.speed = speed;
        let keys = follow(Build::Forklift, from, &route);
        self.keys.extend(keys.into_iter().skip(1).map(|mut key| {
            key.at.y = from.at.y;
            key
        }));
    }

    /// Moves the forks while the forklift stands. Returns the time at the end.
    fn lift(&mut self, y: f64) -> f64 {
        let mut key = self.last();
        key.t += ((y - key.at.y).abs() / LIFT).max(0.4);
        key.at.y = y;
        self.keys.push(key);
        key.t
    }

    /// From the door to a pallet space, there up to the shelf and into it.
    fn approach_rack(&mut self, side: &Side, door: f64, at: Point, aisle: f64) {
        let into = (at.x - aisle).signum();
        let radius = Build::Forklift.radius();
        // The forklift turns from one half of the aisle into the other one.
        let lane = aisle - into * radius / 2.0;
        let turn = (lane - door).signum();
        let back = door - turn * (radius + 0.2);
        self.drive(
            SPEED,
            vec![
                vec![
                    (door, side.door),
                    (door, side.lane_in),
                    (back, side.lane_in),
                ],
                vec![
                    (back, side.lane_in),
                    (lane, side.lane_in),
                    (lane, at.z),
                    (lane + into * radius, at.z),
                ],
            ],
        );
    }

    /// Into the shelf or out of it.
    fn reach(&mut self, at: Point, aisle: f64, inside: bool) {
        let into = (at.x - aisle).signum();
        let near = (aisle + into * Build::Forklift.radius() / 2.0, at.z);
        let far = (at.x - into * FORKS, at.z);
        self.drive(
            SLOW,
            vec![if inside {
                vec![near, far]
            } else {
                vec![far, near]
            }],
        );
    }

    /// Backwards away from the rack, and forwards to a place at the door.
    fn return_to_door(&mut self, side: &Side, door: f64, until: f64, at: Point, aisle: f64) {
        let into = (at.x - aisle).signum();
        let radius = Build::Forklift.radius();
        let lane = aisle - into * radius / 2.0;
        let back = at.z + side.ahead * (radius + 0.2);
        let mut way = vec![(lane, back)];
        if (door - lane).abs() > 2.0 * radius {
            way.extend([(lane, side.lane_out), (door, side.lane_out)]);
        } else {
            // Too close for two full turns.
            let bend = side.lane_out + side.ahead * 2.0;
            way.extend([(lane, bend), (door, bend - side.ahead * 4.0)]);
        }
        way.push((door, until));
        self.drive(
            SPEED,
            vec![
                vec![(lane + into * radius, at.z), (lane, at.z), (lane, back)],
                way,
            ],
        );
    }
}

fn round(value: f64) -> f64 {
    (value * 100.0).round() / 100.0
}

/// Position of a pallet and the middle of its aisle.
fn position(space: usize, pallet: usize) -> (Point, f64) {
    let side = space / LOTS_PER_SIDE;
    let sign = if side.is_multiple_of(2) { -1.0 } else { 1.0 };
    let rack = FIRST_RACK + (side / 2) as f64 * RACK_PITCH;
    let column = (space % LOTS_PER_SIDE) * LOT_COLUMNS + pallet / LEVELS;
    let at = Point {
        x: rack + sign * 0.7,
        y: (pallet % LEVELS) as f64 * LEVEL + 0.15,
        z: FIRST_COLUMN + column as f64 * COLUMN,
    };
    (at, rack + sign * RACK_PITCH / 2.0)
}

fn lot(space: usize, pallets: usize, goods: u32, port: u32) -> Lot {
    let at = (0..pallets)
        .map(|pallet| {
            let point = position(space, pallet).0;
            [round(point.x), round(point.y), round(point.z)]
        })
        .collect();
    Lot {
        goods,
        port,
        pallets,
        container: None,
        age: 0,
        at,
    }
}

impl Warehouse {
    pub fn new(rng: &mut Rng, goods: u32, ports: u32, duration: f64) -> Self {
        let forklifts = (0..WAREHOUSE_DOORS.len() + OUT_FORKLIFTS)
            .map(|i| {
                let inbound = i < WAREHOUSE_DOORS.len();
                vec![Key {
                    t: 0.0,
                    at: Point {
                        x: if inbound {
                            WAREHOUSE_DOORS[i]
                        } else {
                            WAREHOUSE[0] + 14.0 + (i - WAREHOUSE_DOORS.len()) as f64 * 28.0
                        },
                        y: LOW,
                        z: if inbound { ARRIVALS.rest } else { EXITS.rest },
                    },
                    heading: if inbound { 0.0 } else { PI },
                }]
            })
            .collect();
        let mut warehouse = Self {
            racks: Racks {
                count: RACKS,
                first: FIRST_RACK,
                pitch: RACK_PITCH,
                start: FIRST_COLUMN,
                column: COLUMN,
                columns: LOTS_PER_SIDE * LOT_COLUMNS,
                levels: LEVELS,
                level: LEVEL,
            },
            lots: Vec::new(),
            carries: Vec::new(),
            forklifts,
            free: Vec::new(),
            traffic: Traffic::default(),
        };
        let mut leaving = Vec::new();
        for space in 0..SPACES {
            if rng.percent(34) {
                warehouse.free.push(space);
                continue;
            }
            let mut own = lot(
                space,
                rng.range(9, 20) as usize,
                rng.range(0, goods - 1),
                rng.range(0, ports - 1),
            );
            own.age = rng.range(5, 200);
            warehouse.lots.push(own);
            if rng.percent(30) {
                leaving.push((warehouse.lots.len() - 1, space));
            }
        }
        for (count, (index, space)) in leaving.into_iter().enumerate() {
            let forklift = WAREHOUSE_DOORS.len() + count % OUT_FORKLIFTS;
            let start = warehouse.last(forklift).t + f64::from(rng.range(120, 1500));
            if start < duration {
                warehouse.send(index, space, forklift, start);
            }
        }
        warehouse
    }

    fn last(&self, forklift: usize) -> Key {
        let keys = &self.forklifts[forklift];
        keys[keys.len() - 1]
    }

    pub fn has_space(&self) -> bool {
        !self.free.is_empty()
    }

    /// Starts a trip as soon as its way is free. Returns the seconds it waits before.
    fn start(&mut self, forklift: usize, trip: Trip) -> f64 {
        let delay = self.traffic.reserve(forklift, Build::Forklift, &trip.keys);
        self.wait(forklift, trip.keys[0].t + delay);
        self.forklifts[forklift].extend(trip.keys.into_iter().skip(1).map(|mut key| {
            key.t += delay;
            key
        }));
        delay
    }

    fn wait(&mut self, forklift: usize, until: f64) {
        let last = self.last(forklift);
        if until > last.t {
            self.forklifts[forklift].push(Key { t: until, ..last });
        }
    }

    /// Unpacks a container at a door, starting at `start`. Returns the time at which it is empty.
    pub fn unpack(
        &mut self,
        container: usize,
        door: usize,
        start: f64,
        goods: u32,
        port: u32,
        rng: &mut Rng,
    ) -> f64 {
        let space = self
            .free
            .remove(rng.range(0, self.free.len() as u32 - 1) as usize);
        let pallets = rng.range(12, 20) as usize;
        let mut own = lot(space, pallets, goods, port);
        own.container = Some(container);
        self.lots.push(own);
        let index = self.lots.len() - 1;
        // Later jobs start at most half an hour before this one.
        self.traffic.clean(start - 1800.0);
        self.wait(door, start);
        let x = WAREHOUSE_DOORS[door];
        for pallet in 0..pallets {
            let (at, aisle) = position(space, pallet);
            let mut trip = Trip {
                keys: vec![self.last(door)],
            };
            // Into the container, then backwards out of it.
            trip.drive(SPEED, vec![vec![(x, ARRIVALS.rest), (x, ARRIVALS.door)]]);
            let pick = trip.lift(LOW + ABOVE);
            trip.approach_rack(&ARRIVALS, x, at, aisle);
            trip.lift(at.y + ABOVE);
            trip.reach(at, aisle, true);
            let drop = trip.lift(at.y);
            trip.reach(at, aisle, false);
            trip.lift(LOW);
            trip.return_to_door(&ARRIVALS, x, ARRIVALS.rest, at, aisle);
            let delay = self.start(door, trip);
            self.carries.push(Carry {
                lot: index,
                pallet,
                forklift: door,
                pick: round(pick + delay),
                drop: round(drop + delay),
                out: false,
            });
        }
        self.last(door).t
    }

    /// Brings a lot to the doors on the other side.
    fn send(&mut self, index: usize, space: usize, forklift: usize, start: f64) {
        self.wait(forklift, start);
        let door = WAREHOUSE[0] + 14.0 + (forklift - WAREHOUSE_DOORS.len()) as f64 * 28.0;
        // The highest pallets of the last column come first.
        for pallet in (0..self.lots[index].pallets).rev() {
            let (at, aisle) = position(space, pallet);
            let mut trip = Trip {
                keys: vec![self.last(forklift)],
            };
            trip.approach_rack(&EXITS, door, at, aisle);
            trip.lift(at.y);
            trip.reach(at, aisle, true);
            let pick = trip.lift(at.y + ABOVE);
            trip.reach(at, aisle, false);
            trip.lift(LOW + ABOVE);
            trip.return_to_door(&EXITS, door, EXITS.door, at, aisle);
            let drop = trip.lift(LOW);
            let delay = self.start(forklift, trip);
            self.carries.push(Carry {
                lot: index,
                pallet,
                forklift,
                pick: round(pick + delay),
                drop: round(drop + delay),
                out: true,
            });
        }
    }
}
