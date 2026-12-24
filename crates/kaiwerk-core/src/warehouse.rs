//! The warehouse in which containers are unpacked. Driverless forklifts bring the pallets of a
//! container to the racks and later to the doors on the other side.

use crate::angle::Angle;
use std::f64::consts::{FRAC_PI_2, PI};

use serde::Serialize;

use crate::geometry::{Point, WAREHOUSE, WAREHOUSE_DOORS};
use crate::rng::Rng;
use crate::simulation::Key;

/// Racks stand along `z`. Both sides of a rack can be reached from their own aisle.
const RACKS: usize = 13;
const RACK_PITCH: f64 = 8.1;
const FIRST_RACK: f64 = 496.5;
const FIRST_COLUMN: f64 = 184.0;
const COLUMN: f64 = 1.5;
pub const LEVELS: usize = 4;
const LEVEL: f64 = 2.1;
/// Every goods lot has its own columns next to each other.
const LOT_COLUMNS: usize = 5;
const LOTS_PER_SIDE: usize = 8;
const SPACES: usize = RACKS * 2 * LOTS_PER_SIDE;
/// Free areas in front of the doors on both sides.
const IN_AREA: f64 = 254.0;
const OUT_AREA: f64 = 178.0;
const SPEED: f64 = 2.6;
const OUT_FORKLIFTS: usize = 4;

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
                        y: 0.15,
                        z: if inbound { IN_AREA + 4.0 } else { OUT_AREA },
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

    /// Drives to a point and turns on the way.
    fn go(&mut self, forklift: usize, x: f64, y: f64, z: f64, heading: f64) {
        let last = self.last(forklift);
        let way = (x - last.at.x).distance(z - last.at.z) / SPEED + (y - last.at.y).abs() / 0.8;
        let turn = (heading - last.heading).abs() * 1.2;
        self.forklifts[forklift].push(Key {
            t: last.t + way.max(turn).max(0.5),
            at: Point { x, y, z },
            heading,
        });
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
        self.wait(door, start);
        let x = WAREHOUSE_DOORS[door];
        for pallet in 0..pallets {
            let (at, aisle) = position(space, pallet);
            let side = if at.x > aisle { FRAC_PI_2 } else { -FRAC_PI_2 };
            // Into the container, then backwards out of it.
            self.go(door, x, 0.15, WAREHOUSE[3] + 1.0, 0.0);
            let pick = self.last(door).t + 4.0;
            self.wait(door, pick);
            self.go(door, x, 0.15, IN_AREA + 8.0, 0.0);
            self.go(door, aisle, 0.15, IN_AREA, side);
            self.go(door, aisle, 0.15, at.z, side);
            self.go(door, aisle, at.y, at.z, side);
            let drop = self.last(door).t + 3.0;
            self.wait(door, drop);
            self.carries.push(Carry {
                lot: index,
                pallet,
                forklift: door,
                pick: round(pick),
                drop: round(drop),
                out: false,
            });
            self.go(door, aisle, 0.15, at.z, side);
            self.go(door, aisle, 0.15, IN_AREA, side);
        }
        self.go(door, x, 0.15, IN_AREA + 4.0, 0.0);
        self.last(door).t
    }

    /// Brings a lot to the doors on the other side.
    fn send(&mut self, index: usize, space: usize, forklift: usize, start: f64) {
        self.wait(forklift, start);
        let door = WAREHOUSE[0] + 14.0 + (forklift - WAREHOUSE_DOORS.len()) as f64 * 28.0;
        // The highest pallets of the last column come first.
        for pallet in (0..self.lots[index].pallets).rev() {
            let (at, aisle) = position(space, pallet);
            let side = if at.x > aisle { FRAC_PI_2 } else { -FRAC_PI_2 };
            self.go(forklift, aisle, 0.15, OUT_AREA, side);
            self.go(forklift, aisle, 0.15, at.z, side);
            self.go(forklift, aisle, at.y, at.z, side);
            let pick = self.last(forklift).t + 3.0;
            self.wait(forklift, pick);
            self.go(forklift, aisle, 0.15, at.z, side);
            self.go(forklift, aisle, 0.15, OUT_AREA, side);
            let out = if side > 0.0 { PI } else { -PI };
            self.go(forklift, door, 0.15, OUT_AREA, out);
            self.go(forklift, door, 0.15, WAREHOUSE[2] - 1.0, out);
            let drop = self.last(forklift).t + 4.0;
            self.wait(forklift, drop);
            self.carries.push(Carry {
                lot: index,
                pallet,
                forklift,
                pick: round(pick),
                drop: round(drop),
                out: true,
            });
            self.go(forklift, door, 0.15, OUT_AREA, out);
        }
    }
}
