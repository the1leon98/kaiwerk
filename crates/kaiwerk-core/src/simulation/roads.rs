//! The ways between the places of the terminal, as lines for the axles of a vehicle.
//!
//! Everybody keeps right. Southbound means towards larger `x`. Trucks drive past their place,
//! stop and back in.

use super::traffic::{AXLES, Build, Route};
use crate::angle::Angle;
use crate::geometry::{
    AROUND_RAIL, BEHIND_HALL, BEHIND_RAIL, BETWEEN_HALLS, DRIVE_LANES, FORECOURT, GATES, LANE,
    LANES_IN, LANES_OUT, PREGATE, PREGATE_LOOP, PUBLIC_END, PUBLIC_ROAD, PUBLIC_WAY, Point,
    QUAY_LANE, RAIL_LANE, ROAD, SCANNER, SCANNER_LANE, TURNING_BAY, WAREHOUSE,
};

const TRUCK: f64 = Build::Truck.radius();
const CARRIER: f64 = Build::Carrier.radius();
/// Way along the quay on which a carrier changes between crane lane and driving lane.
const MERGE_START: f64 = 4.0;
/// Straight way of a truck before and after its place below the railway cranes.
const RAIL_STRAIGHT: f64 = 17.0;
const RAIL_EXIT: f64 = 12.0;
/// Room for the last corner of a change of lanes.
const EASE: f64 = 6.0;
/// Trucks wait in front of the tunnel and stop behind it.
pub const SCAN_START: f64 = SCANNER[0] + 12.0;
pub const SCAN_END: f64 = SCANNER[1] - 8.0;
/// The way to the X-ray tunnel leaves the road here at an angle of 45 degrees.
const CUSTOMS_ROAD: f64 = SCAN_START + AXLES + EASE + SCANNER_LANE - NORTHBOUND;

const SOUTHBOUND: f64 = ROAD + LANE;
const NORTHBOUND: f64 = ROAD - LANE;

type Points = Vec<(f64, f64)>;
type At = (f64, f64);

const fn lane(direction: f64) -> f64 {
    if direction > 0.0 {
        SOUTHBOUND
    } else {
        NORTHBOUND
    }
}

/// Axles of a truck at a place. It always faces the road that it came from.
fn axles((x, z): At) -> At {
    let behind_road = z > ROAD && z < WAREHOUSE[2];
    (x, if behind_road { z + AXLES } else { z - AXLES })
}

/// Continues a way on a lane into a place beside it.
fn back_in(mut way: Points, direction: f64, lane: f64, to: At) -> Vec<Points> {
    let turn = (to.0 + direction * TRUCK, lane);
    way.push(turn);
    vec![way, vec![turn, (to.0, lane), axles(to)]]
}

/// Drives out of a place, forward to the road.
fn out(from: At, direction: f64) -> Points {
    vec![axles(from), (from.0, lane(direction))]
}

fn is_warehouse(place: At) -> bool {
    place.1 > WAREHOUSE[2]
}

fn is_rail(place: At) -> bool {
    (place.1 - RAIL_LANE).abs() < 0.1
}

/// From one place to another one.
pub fn drive(from: At, to: At) -> Route {
    if is_rail(from) {
        return from_rail(from.0, to);
    }
    if is_rail(to) {
        return to_rail(from, to.0);
    }
    if is_warehouse(to) {
        return to_warehouse(from, to);
    }
    if is_warehouse(from) {
        return from_warehouse(from, to);
    }
    let direction = if to.0 >= from.0 { 1.0 } else { -1.0 };
    Route::new(back_in(
        out(from, direction),
        direction,
        lane(direction),
        to,
    ))
}

/// To a place below the railway cranes. Trucks arrive there from the north.
fn to_rail(from: At, x: f64) -> Route {
    let stop = x - AXLES;
    let latest = stop - RAIL_STRAIGHT - TRUCK;
    let room = 2.0 * TRUCK;
    let mut way = if from.0 <= latest - room {
        let mut way = out(from, 1.0);
        way.push((latest, SOUTHBOUND));
        way
    } else if from.0 <= latest && from.1 < ROAD {
        // Straight across the road.
        vec![axles(from)]
    } else {
        let column = latest.min(from.0 - room);
        let mut way = out(from, -1.0);
        way.push((column, NORTHBOUND));
        way
    };
    let column = way[way.len() - 1].0;
    way.extend([(column, RAIL_LANE), (stop, RAIL_LANE)]);
    Route::new(vec![way])
}

fn from_rail(x: f64, to: At) -> Route {
    let stop = x - AXLES;
    let column = stop + RAIL_EXIT + TRUCK;
    let direction = if to.0 >= column { 1.0 } else { -1.0 };
    let way = vec![
        (stop, RAIL_LANE),
        (column, RAIL_LANE),
        (column, lane(direction)),
    ];
    Route::new(back_in(way, direction, lane(direction), to))
}

/// Around the closed end of the railway and between the two halls to the doors at the back.
fn to_warehouse(from: At, to: At) -> Route {
    // From the last blocks in the south, the first of the two roads is behind the truck or too
    // near for its two corners.
    let room = 2.0 * TRUCK;
    let near = AROUND_RAIL[0] - LANE;
    let (direction, column) = if from.0 + room <= near {
        (1.0, near)
    } else if from.0 - room >= near {
        (-1.0, near)
    } else {
        (1.0, AROUND_RAIL[1] - LANE)
    };
    let mut way = out(from, direction);
    way.extend([
        (column, lane(direction)),
        (column, BEHIND_RAIL - LANE),
        (BETWEEN_HALLS - LANE, BEHIND_RAIL - LANE),
        (BETWEEN_HALLS - LANE, BEHIND_HALL - LANE),
    ]);
    Route::new(back_in(way, -1.0, BEHIND_HALL - LANE, to))
}

fn from_warehouse(from: At, to: At) -> Route {
    let column = AROUND_RAIL[0] + LANE;
    let direction = if to.0 >= column { 1.0 } else { -1.0 };
    let way = vec![
        axles(from),
        (from.0, BEHIND_HALL + LANE),
        (BETWEEN_HALLS + LANE, BEHIND_HALL + LANE),
        (BETWEEN_HALLS + LANE, BEHIND_RAIL + LANE),
        (column, BEHIND_RAIL + LANE),
        (column, lane(direction)),
    ];
    Route::new(back_in(way, direction, lane(direction), to))
}

/// The tunnel is entered from the south. Trucks from places next to it or north of it first
/// turn around in the gap between the blocks.
pub fn to_scanner(from: At, landside: f64) -> Route {
    let mut parts = Vec::new();
    let mut way = out(from, -1.0);
    if from.0 < CUSTOMS_ROAD + EASE + TRUCK {
        let bay = (TURNING_BAY, landside);
        parts = back_in(out(from, 1.0), 1.0, SOUTHBOUND, bay);
        way = out(bay, -1.0);
    }
    way.extend([
        (CUSTOMS_ROAD, NORTHBOUND),
        (CUSTOMS_ROAD - SCANNER_LANE + NORTHBOUND, SCANNER_LANE),
        (SCAN_START + AXLES, SCANNER_LANE),
    ]);
    parts.push(way);
    Route::new(parts)
}

/// Slowly through the tunnel.
pub fn scan(seconds: f64) -> Route {
    let ends = [SCAN_START, SCAN_END].map(|x| (x + AXLES, SCANNER_LANE));
    Route {
        speed: (SCAN_START - SCAN_END) / seconds,
        ..Route::new(vec![ends.into()])
    }
}

/// From the exit of the tunnel to a bay or a door of customs.
pub fn from_scanner(to: At) -> Route {
    let way = vec![(SCAN_END + AXLES, SCANNER_LANE)];
    Route::new(back_in(way, -1.0, SCANNER_LANE, to))
}

/// Place and heading of a truck that appears on the public road.
pub fn appear() -> (Point, f64) {
    let [near, far] = PUBLIC_WAY[0];
    let heading = (near - far).direction(PUBLIC_ROAD[0] - PUBLIC_END);
    let at = Point {
        x: far + heading.sine() * AXLES,
        y: 0.0,
        z: PUBLIC_END + heading.cosine() * AXLES,
    };
    (at, heading)
}

/// From the public road around the pre-gate to a lane of the entrance.
pub fn arrive(gate: usize) -> Route {
    let [down, up] = PREGATE_LOOP;
    Route::new(vec![vec![
        (PUBLIC_WAY[0][1], PUBLIC_END),
        (PUBLIC_WAY[0][0], PUBLIC_ROAD[0]),
        (down, PUBLIC_ROAD[0]),
        (down, PREGATE),
        (up, PREGATE),
        (up, FORECOURT),
        (LANES_IN[gate], FORECOURT),
        (LANES_IN[gate], GATES[0] - AXLES),
    ]])
}

pub fn gate_to_place(gate: usize, to: At) -> Route {
    let x = LANES_IN[gate];
    let way = vec![(x, GATES[0] - AXLES), (x, SOUTHBOUND)];
    Route::new(back_in(way, 1.0, SOUTHBOUND, to))
}

pub fn place_to_gate(from: At, gate: usize) -> Route {
    let x = LANES_OUT[gate];
    let mut way = out(from, -1.0);
    way.extend([(x, NORTHBOUND), (x, GATES[1] + AXLES)]);
    Route::new(vec![way])
}

pub fn leave(gate: usize) -> Route {
    let x = LANES_OUT[gate];
    Route::new(vec![vec![
        (x, GATES[1] + AXLES),
        (x, PUBLIC_ROAD[1]),
        (PUBLIC_WAY[1][0], PUBLIC_ROAD[1]),
        (PUBLIC_WAY[1][1], PUBLIC_END),
    ]])
}

/// From a quay crane to a place in front of the yard.
pub fn quay_to_yard(x: f64, to: At) -> Route {
    let mut best: Option<Route> = None;
    for direction in [1.0, -1.0] {
        let lane = DRIVE_LANES[usize::from(direction > 0.0)];
        for start in [direction, -direction] {
            // The lane is reached at an angle of 40 degrees.
            let slope = (lane - QUAY_LANE) / 40f64.to_radians().tangent();
            let merged = x + start * (MERGE_START + slope);
            let ready = merged + start * MERGE_START;
            if (to.0 - ready) * direction < CARRIER {
                continue;
            }
            let way = vec![
                (x, QUAY_LANE),
                (x + start * MERGE_START, QUAY_LANE),
                (merged, lane),
            ];
            let end = [(to.0, lane), to];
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
pub fn yard_to_yard(from: At, to: At) -> Route {
    let direction = if to.0 >= from.0 { 1.0 } else { -1.0 };
    let lane = DRIVE_LANES[usize::from(direction > 0.0)];
    let corner = (from.0, lane);
    if (to.0 - from.0).abs() >= 2.0 * CARRIER {
        return Route::new(vec![vec![from, corner, (to.0, lane), to]]);
    }
    let turn = (from.0 - direction * CARRIER, lane);
    Route::new(vec![vec![from, corner, turn], vec![turn, (to.0, lane), to]])
}
