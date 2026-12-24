//! The ways between the places of the terminal, as lines for the axles of a vehicle.
//!
//! On the road, everybody keeps right: eastbound means towards larger `x`. Trucks drive past
//! their place, stop and back in. To turn around they back into a free turning bay.

use super::traffic::{AXLES, Build, Route};
use crate::angle::Angle;
use crate::geometry::{DRIVE_LANES, FAR, GATE, LANES_IN, LANES_OUT, QUAY_LANE, RAIL_LANE};
use crate::geometry::{SCANNER, SCANNER_LANE, WATERSIDE};

const TRUCK: f64 = Build::Truck.radius();
const CARRIER: f64 = Build::Carrier.radius();
/// Way along the quay on which a carrier changes between crane lane and driving lane.
const MERGE_START: f64 = 4.0;
/// Trucks change to the railway lane at an angle of 45 degrees. Straight way before the stop.
const RAIL_STRAIGHT: f64 = 17.0;
const RAIL_EXIT: f64 = 12.0;
/// Room for the last corner of a change of lanes.
const EASE: f64 = 6.0;
/// The way to the X-ray tunnel leaves the road here.
const CUSTOMS_ROAD: f64 = 298.0;
/// Trucks wait in front of the tunnel and stop behind it.
pub const SCAN_START: f64 = SCANNER[0] - 12.0;
pub const SCAN_END: f64 = SCANNER[1] + 8.0;

type Points = Vec<(f64, f64)>;

/// Main road of the terminal and the bays where trucks turn around.
pub struct Roads {
    east: f64,
    west: f64,
    rail: f64,
    landside: f64,
    bays: Vec<f64>,
}

impl Roads {
    pub fn new(road: f64, landside: f64, bays: Vec<f64>) -> Self {
        Self {
            east: road + LANES_IN[0],
            west: road + LANES_OUT[0],
            rail: road + RAIL_LANE,
            landside,
            bays,
        }
    }

    fn lane(&self, direction: f64) -> f64 {
        if direction > 0.0 {
            self.east
        } else {
            self.west
        }
    }

    /// Continues a way on the road into a place beside it. `z` is the middle of the container.
    fn back_in(&self, mut way: Points, direction: f64, x: f64, z: f64) -> Vec<Points> {
        let lane = self.lane(direction);
        let turn = (x + direction * TRUCK, lane);
        way.push(turn);
        vec![way, vec![turn, (x, lane), (x, z - AXLES)]]
    }

    /// Drives out of a place, forward to the road.
    fn out(&self, x: f64, z: f64, direction: f64) -> Points {
        vec![(x, z - AXLES), (x, self.lane(direction))]
    }

    /// From one place beside the road to another one.
    pub fn place_to_place(&self, from: (f64, f64), to: (f64, f64)) -> Route {
        let direction = if to.0 >= from.0 { 1.0 } else { -1.0 };
        Route::new(self.back_in(self.out(from.0, from.1, direction), direction, to.0, to.1))
    }

    /// To a place below the railway cranes. Trucks arrive there from the west.
    pub fn place_to_rail(&self, from: (f64, f64), x: f64) -> Route {
        let axles = x - AXLES;
        let change = axles - RAIL_STRAIGHT - (self.rail - self.east);
        let limit = change - EASE - TRUCK;
        let mut parts = Vec::new();
        let mut way = self.out(from.0, from.1, 1.0);
        if from.0 > limit {
            let bay = self.bay(|bay| bay <= limit && bay < from.0, true);
            parts = self.back_in(self.out(from.0, from.1, -1.0), -1.0, bay, self.landside);
            way = self.out(bay, self.landside, 1.0);
        }
        way.extend([
            (change, self.east),
            (axles - RAIL_STRAIGHT, self.rail),
            (axles, self.rail),
        ]);
        parts.push(way);
        Route::new(parts)
    }

    pub fn rail_to_place(&self, x: f64, to: (f64, f64)) -> Route {
        let axles = x - AXLES;
        let change = axles + RAIL_EXIT;
        let merged = change + self.rail - self.east;
        let way = vec![(axles, self.rail), (change, self.rail), (merged, self.east)];
        let first = merged + EASE - TRUCK;
        if to.0 >= first {
            return Route::new(self.back_in(way, 1.0, to.0, to.1));
        }
        let bay = self.bay(|bay| bay >= first && bay > to.0, false);
        let mut parts = self.back_in(way, 1.0, bay, self.landside);
        parts.extend(self.back_in(self.out(bay, self.landside, -1.0), -1.0, to.0, to.1));
        Route::new(parts)
    }

    /// The nearest suitable turning bay, seen from the west or from the east.
    fn bay(&self, suits: impl Fn(f64) -> bool, last: bool) -> f64 {
        let mut bays = self.bays.iter().copied().filter(|&bay| suits(bay));
        let found = if last { bays.next_back() } else { bays.next() };
        found.expect("there are turning bays on both sides of the railway cranes")
    }

    pub fn place_to_scanner(&self, from: (f64, f64)) -> Route {
        let mut way = self.out(from.0, from.1, 1.0);
        way.extend([
            (CUSTOMS_ROAD, self.east),
            (CUSTOMS_ROAD, SCANNER_LANE),
            (SCAN_START - AXLES, SCANNER_LANE),
        ]);
        Route::new(vec![way])
    }

    /// Slowly through the tunnel.
    pub fn scan(seconds: f64) -> Route {
        let ends = [SCAN_START, SCAN_END].map(|x| (x - AXLES, SCANNER_LANE));
        Route {
            speed: (SCAN_END - SCAN_START) / seconds,
            ..Route::new(vec![ends.into()])
        }
    }

    /// From the exit of the tunnel to a bay or a door of customs.
    pub fn scanner_to_bay(x: f64, z: f64) -> Route {
        let turn = (x + TRUCK, SCANNER_LANE);
        Route::new(vec![
            vec![(SCAN_END - AXLES, SCANNER_LANE), turn],
            vec![turn, (x, SCANNER_LANE), (x, z - AXLES)],
        ])
    }

    /// From the public road to a lane of the gate.
    pub fn arrive(&self, gate: usize) -> Route {
        let own = self.east + LANES_IN[gate] - LANES_IN[0];
        Route::new(vec![vec![
            (-FAR, self.east),
            (GATE - 130.0, self.east),
            (GATE - 85.0, own),
            (GATE - AXLES, own),
        ]])
    }

    pub fn gate_to_place(&self, gate: usize, to: (f64, f64)) -> Route {
        let own = self.east + LANES_IN[gate] - LANES_IN[0];
        let way = vec![
            (GATE - AXLES, own),
            (GATE + 25.0, own),
            (GATE + 60.0, self.east),
        ];
        Route::new(self.back_in(way, 1.0, to.0, to.1))
    }

    pub fn place_to_gate(&self, from: (f64, f64), gate: usize) -> Route {
        let own = self.west + LANES_OUT[gate] - LANES_OUT[0];
        let mut way = self.out(from.0, from.1, -1.0);
        way.extend([
            (GATE + 60.0, self.west),
            (GATE + 25.0, own),
            (GATE + AXLES, own),
        ]);
        Route::new(vec![way])
    }

    pub fn leave(&self, gate: usize) -> Route {
        let own = self.west + LANES_OUT[gate] - LANES_OUT[0];
        Route::new(vec![vec![
            (GATE + AXLES, own),
            (GATE - 85.0, own),
            (GATE - 130.0, self.west),
            (-FAR, self.west),
        ]])
    }
}

/// From a quay crane to a place in front of the yard.
pub fn quay_to_yard(x: f64, to: f64) -> Route {
    let mut best: Option<Route> = None;
    for direction in [1.0, -1.0] {
        let lane = DRIVE_LANES[usize::from(direction > 0.0)];
        for start in [direction, -direction] {
            // The lane is reached at an angle of 40 degrees.
            let slope = (lane - QUAY_LANE) / 40f64.to_radians().tangent();
            let merged = x + start * (MERGE_START + slope);
            let ready = merged + start * MERGE_START;
            if (to - ready) * direction < CARRIER {
                continue;
            }
            let way = vec![
                (x, QUAY_LANE),
                (x + start * MERGE_START, QUAY_LANE),
                (merged, lane),
            ];
            let end = [(to, lane), (to, WATERSIDE)];
            let route = if start == direction {
                Route::new(vec![[way, end.into()].concat()])
            } else {
                let turn = (ready, lane);
                Route::new(vec![[way, vec![turn]].concat(), vec![turn, end[0], end[1]]])
            };
            if best
                .as_ref()
                .is_none_or(|known| route.cost() < known.cost())
            {
                best = Some(route);
            }
        }
    }
    best.expect("every place is on one side of the crane")
}

/// Between two places in front of the yard.
pub fn yard_to_yard(from: f64, to: f64) -> Route {
    let direction = if to >= from { 1.0 } else { -1.0 };
    let lane = DRIVE_LANES[usize::from(direction > 0.0)];
    let (start, corner) = ((from, WATERSIDE), (from, lane));
    if (to - from).abs() >= 2.0 * CARRIER {
        return Route::new(vec![vec![start, corner, (to, lane), (to, WATERSIDE)]]);
    }
    let turn = (from - direction * CARRIER, lane);
    Route::new(vec![
        vec![start, corner, turn],
        vec![turn, (to, lane), (to, WATERSIDE)],
    ])
}
