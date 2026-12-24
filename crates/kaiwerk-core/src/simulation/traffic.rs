//! How vehicles drive: along lanes and arcs, with a trailer, and never through each other.
//!
//! A trip is planned as a whole. It starts as soon as its way is free from the first to the last
//! metre, so vehicles wait at their place and not in the middle of the road.

use crate::angle::Angle;
use std::f64::consts::PI;
use std::ops::Range;

use super::Key;
use crate::geometry::{FAR, Point};

/// Metres per second and metres per second squared.
const SPEED: f64 = 6.0;
const CORNER_SPEED: f64 = 3.2;
const BACKING_SPEED: f64 = 2.2;
const ACCELERATION: f64 = 1.0;
/// Seconds between two vehicles at the same place.
const GAP: f64 = 1.2;
/// Free space around a vehicle in metres.
const SPACE: f64 = 0.35;
/// Trips are compared with others for this many seconds more than their delay so far.
const LOOK_AHEAD: f64 = 30.0;
/// The tractor turns in and out over this distance.
const STEERING: f64 = 7.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Build {
    /// Driverless and symmetric, steers with all wheels and drives in both directions.
    Carrier,
    /// Tractor with a trailer. The position is the middle of the container on the trailer.
    Truck,
    /// Steers with the wheels at the back. The position is the axle in front, below the mast.
    Forklift,
}

/// Distance from the middle of the container back to the axles of the trailer. They follow the
/// path, everything in front of them swings out.
pub const AXLES: f64 = 4.3;
/// Distance from the middle of the container to the joint between trailer and tractor.
pub const JOINT: f64 = 5.1;

impl Build {
    pub const fn axles(self) -> f64 {
        match self {
            Self::Carrier | Self::Forklift => 0.0,
            Self::Truck => AXLES,
        }
    }

    pub const fn radius(self) -> f64 {
        match self {
            Self::Carrier => 10.0,
            Self::Truck => 12.0,
            Self::Forklift => 1.3,
        }
    }

    const fn corner_speed(self) -> f64 {
        match self {
            Self::Carrier | Self::Truck => CORNER_SPEED,
            Self::Forklift => 1.4,
        }
    }

    const fn backing_speed(self) -> f64 {
        match self {
            Self::Carrier => SPEED,
            Self::Truck => BACKING_SPEED,
            Self::Forklift => 1.8,
        }
    }
}

/// A rectangle on the ground.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Footprint {
    pub x: f64,
    pub z: f64,
    /// Direction of the long side, as sine and cosine of the heading.
    pub ahead: [f64; 2],
    pub half_length: f64,
    pub half_width: f64,
}

impl Footprint {
    /// `ahead` is the direction as sine and cosine. The shape reaches from `from` to `to` in it.
    fn new(x: f64, z: f64, ahead: (f64, f64), from: f64, to: f64, half_width: f64) -> Self {
        let middle = f64::midpoint(from, to);
        let (sin, cos) = ahead;
        Self {
            x: x + sin * middle,
            z: z + cos * middle,
            ahead: [sin, cos],
            half_length: (to - from) / 2.0,
            half_width,
        }
    }

    fn grown(self, length: f64, width: f64) -> Self {
        Self {
            half_length: self.half_length + length,
            half_width: self.half_width + width,
            ..self
        }
    }

    pub fn touches(&self, other: &Self) -> bool {
        let (dx, dz) = (other.x - self.x, other.z - self.z);
        let reach = self.half_length + self.half_width + other.half_length + other.half_width;
        if dx.abs() > reach || dz.abs() > reach {
            return false;
        }
        // Two rectangles are apart if one of their four directions separates them.
        [self, other].into_iter().all(|shape| {
            let [sin, cos] = shape.ahead;
            [(sin, cos), (cos, -sin)].into_iter().all(|(ax, az)| {
                let size = |shape: &Self| {
                    let [sin, cos] = shape.ahead;
                    (sin * ax + cos * az).abs() * shape.half_length
                        + (cos * ax - sin * az).abs() * shape.half_width
                };
                (dx * ax + dz * az).abs() < size(self) + size(other)
            })
        })
    }
}

/// Place between two key frames. A change of the heading while driving means an arc.
pub fn between(a: &Key, b: &Key, share: f64) -> Key {
    let turn = b.heading - a.heading;
    let (dx, dz) = (b.at.x - a.at.x, b.at.z - a.at.z);
    let (sin, cos) = if turn.abs() < 1e-6 {
        (0.0, share)
    } else {
        // Shorter chord of the same circle, turned back by the part that is still missing.
        let part = (turn * share / 2.0).sine() / (turn / 2.0).sine();
        let (sin, cos) = ((share - 1.0) * turn / 2.0).sine_cosine();
        (sin * part, cos * part)
    };
    Key {
        t: a.t + (b.t - a.t) * share,
        at: Point {
            x: a.at.x + dx * cos + dz * sin,
            y: a.at.y + (b.at.y - a.at.y) * share,
            z: a.at.z + dz * cos - dx * sin,
        },
        heading: a.heading + turn * share,
    }
}

/// Place on a path. Before and after the path its ends apply.
pub fn pose(keys: &[Key], t: f64) -> Key {
    let next = keys.partition_point(|key| key.t <= t);
    if next == 0 {
        return keys[0];
    }
    match keys.get(next) {
        Some(b) => between(
            &keys[next - 1],
            b,
            (t - keys[next - 1].t) / (b.t - keys[next - 1].t),
        ),
        None => keys[next - 1],
    }
}

/// Curvature of the path of the axles between two key frames and the length of this part.
fn bend(a: &Key, b: &Key) -> (f64, f64) {
    if a.heading == b.heading {
        return (0.0, (b.at.x - a.at.x).distance(b.at.z - a.at.z));
    }
    let axle = |key: &Key| {
        (
            key.at.x - key.heading.sine() * AXLES,
            key.at.z - key.heading.cosine() * AXLES,
        )
    };
    let ((ax, az), (bx, bz)) = (axle(a), axle(b));
    let (dx, dz) = (bx - ax, bz - az);
    let turn = b.heading - a.heading;
    let chord = dx.distance(dz);
    if chord < 1e-6 {
        return (0.0, 0.0);
    }
    let middle = f64::midpoint(a.heading, b.heading);
    let sign = (dx * middle.sine() + dz * middle.cosine()).signum();
    let length = if turn.abs() < 1e-6 {
        chord
    } else {
        chord * (turn / 2.0) / (turn / 2.0).sine()
    };
    (sign * turn / length, length)
}

/// Angle between tractor and trailer. The trailer follows an arc only if the tractor in front
/// of it is turned, and it takes a few metres to get there.
pub fn joint_angle(keys: &[Key], t: f64) -> f64 {
    let next = keys.partition_point(|key| key.t <= t);
    if next == 0 {
        return 0.0;
    }
    let share = keys
        .get(next)
        .map_or(0.0, |b| (t - keys[next - 1].t) / (b.t - keys[next - 1].t));
    joint(keys.len() - 1, next - 1, share, |i| {
        bend(&keys[i], &keys[i + 1])
    })
}

/// The same for a place in part `at` of a path with `parts` parts, whose bends are known.
fn joint(parts: usize, at: usize, share: f64, bend: impl Fn(usize) -> (f64, f64)) -> f64 {
    let mut sum = 0.0;
    let mut add = |i: usize, share: f64, left: &mut f64| {
        let (curve, length) = bend(i);
        let part = (length * share).min(*left);
        sum += curve * part;
        *left -= part;
    };
    let mut left = STEERING / 2.0;
    for i in at..parts {
        add(i, if i == at { 1.0 - share } else { 1.0 }, &mut left);
        if left <= 0.0 {
            break;
        }
    }
    let mut left = STEERING / 2.0;
    for i in (0..(at + 1).min(parts)).rev() {
        add(i, if i == at { share } else { 1.0 }, &mut left);
        if left <= 0.0 {
            break;
        }
    }
    if sum == 0.0 {
        return 0.0;
    }
    ((JOINT + AXLES) * sum / STEERING).arc_tangent()
}

/// Ground covered by a vehicle: one rectangle, or two for trailer and tractor.
pub fn footprints(build: Build, keys: &[Key], t: f64) -> Vec<Footprint> {
    let at = pose(keys, t);
    let ahead = at.heading.sine_cosine();
    let front = match build {
        Build::Truck => (at.heading + joint_angle(keys, t)).sine_cosine(),
        _ => ahead,
    };
    let (first, second) = shapes(build, at.at, ahead, front);
    std::iter::once(first).chain(second).collect()
}

/// Rectangles of a vehicle. The tractor of a truck has the direction `front`.
fn shapes(
    build: Build,
    at: Point,
    ahead: (f64, f64),
    front: (f64, f64),
) -> (Footprint, Option<Footprint>) {
    let shape = |from, to, half_width| Footprint::new(at.x, at.z, ahead, from, to, half_width);
    match build {
        Build::Carrier => (shape(-7.4, 7.4, 1.5), None),
        // With a pallet on its forks.
        Build::Forklift => (shape(-2.2, 2.0, 0.65), None),
        Build::Truck => {
            let (x, z) = (at.x + ahead.0 * JOINT, at.z + ahead.1 * JOINT);
            let tractor = Footprint::new(x, z, front, -1.0, 5.0, 1.3);
            (shape(-6.4, 6.2, 1.3), Some(tractor))
        }
    }
}

/// A way as straight lines for the axles. Corners become arcs. After every part the vehicle
/// stops and drives in the opposite direction.
#[derive(Debug, Clone)]
pub struct Route {
    pub parts: Vec<Vec<(f64, f64)>>,
    pub speed: f64,
}

impl Route {
    pub fn new(parts: Vec<Vec<(f64, f64)>>) -> Self {
        Self {
            parts,
            speed: SPEED,
        }
    }

    pub fn reversed(mut self) -> Self {
        self.parts.reverse();
        for part in &mut self.parts {
            part.reverse();
        }
        self
    }

    /// Length, with some extra metres for every change of direction.
    pub fn cost(&self) -> f64 {
        let length: f64 = self
            .parts
            .iter()
            .flat_map(|part| part.windows(2))
            .map(|pair| (pair[1].0 - pair[0].0).distance(pair[1].1 - pair[0].1))
            .sum();
        length + self.parts.len() as f64 * 40.0
    }
}

enum Piece {
    Line(f64),
    /// Length and change of the heading.
    Arc(f64, f64),
}

fn turned(from: f64, to: f64) -> f64 {
    (to - from + PI).rem_euclid(2.0 * PI) - PI
}

/// Lines and arcs of one part, and its direction at the start.
fn pieces(points: &[(f64, f64)], radius: f64) -> (f64, Vec<Piece>) {
    let direction =
        |i: usize| (points[i + 1].0 - points[i].0).direction(points[i + 1].1 - points[i].1);
    let length = |i: usize| (points[i + 1].0 - points[i].0).distance(points[i + 1].1 - points[i].1);
    let mut list = Vec::new();
    let mut cut = 0.0;
    for i in 0..points.len() - 1 {
        let turn = if i + 2 < points.len() {
            turned(direction(i), direction(i + 1))
        } else {
            0.0
        };
        let corner = radius * (turn.abs() / 2.0).tangent();
        let line = length(i) - cut - corner;
        debug_assert!(line > -0.01, "corner too tight: {points:?}");
        if line > 0.01 {
            list.push(Piece::Line(line));
        }
        if turn.abs() > 1e-6 {
            list.push(Piece::Arc(radius * turn.abs(), turn));
        }
        cut = corner;
    }
    (direction(0), list)
}

/// Key frames of a trip, starting with the given place.
pub fn follow(build: Build, from: Key, route: &Route) -> Vec<Key> {
    let axles = build.axles();
    let mut keys = vec![from];
    let (mut x, mut z) = route.parts[0][0];
    let (mut heading, mut t) = (from.heading, from.t);
    for part in &route.parts {
        let (start, list) = pieces(part, build.radius());
        let forward = (start - heading).cosine() > 0.0;
        let top = if forward {
            route.speed
        } else {
            route.speed.min(build.backing_speed())
        };
        let corner = top.min(build.corner_speed());
        let side = if forward { 0.0 } else { PI };
        let mut push = |t: f64, x: f64, z: f64, heading: f64| {
            let at = Point {
                x: x + heading.sine() * axles,
                y: 0.0,
                z: z + heading.cosine() * axles,
            };
            keys.push(Key { t, at, heading });
        };
        for (i, piece) in list.iter().enumerate() {
            match *piece {
                Piece::Arc(length, turn) => {
                    let direction = heading + side + turn / 2.0;
                    let chord = length * (turn / 2.0).sine() / (turn / 2.0);
                    x += direction.sine() * chord;
                    z += direction.cosine() * chord;
                    heading += turn;
                    t += length / corner;
                    push(t, x, z, heading);
                }
                Piece::Line(length) => {
                    let edge = |inner: bool| if inner { corner } else { 0.0 };
                    let (v0, v1) = (edge(i > 0), edge(i + 1 < list.len()));
                    let peak = ((v0 * v0 + v1 * v1) / 2.0 + ACCELERATION * length)
                        .sqrt()
                        .min(top);
                    let ramp = |v: f64| (peak * peak - v * v).max(0.0) / 2.0 / ACCELERATION;
                    let (up, down) = (ramp(v0).min(length), ramp(v1).min(length));
                    let cruise = (length - up - down).max(0.0);
                    for (way, speed) in [
                        (up, f64::midpoint(v0, peak)),
                        (cruise, peak),
                        (down, f64::midpoint(v1, peak)),
                    ] {
                        if way > 0.01 {
                            x += (heading + side).sine() * way;
                            z += (heading + side).cosine() * way;
                            t += way / speed;
                            push(t, x, z, heading);
                        }
                    }
                }
            }
        }
    }
    keys
}

/// Smallest and largest `x` and `z`. Comparing two of them is much faster than two shapes.
#[derive(Debug, Clone, Copy)]
struct Bounds {
    low: [f64; 2],
    high: [f64; 2],
}

impl Bounds {
    fn of(shape: &Footprint) -> Self {
        let (sin, cos) = (shape.ahead[0].abs(), shape.ahead[1].abs());
        let x = sin * shape.half_length + cos * shape.half_width;
        let z = cos * shape.half_length + sin * shape.half_width;
        Self {
            low: [shape.x - x, shape.z - z],
            high: [shape.x + x, shape.z + z],
        }
    }

    fn with(self, other: Self) -> Self {
        Self {
            low: [0, 1].map(|axis| self.low[axis].min(other.low[axis])),
            high: [0, 1].map(|axis| self.high[axis].max(other.high[axis])),
        }
    }

    fn overlap(&self, other: &Self) -> bool {
        self.low[0] < other.high[0]
            && other.low[0] < self.high[0]
            && self.low[1] < other.high[1]
            && other.low[1] < self.high[1]
    }
}

#[derive(Debug, Clone, Copy)]
struct Claim {
    from: f64,
    to: f64,
    shape: Footprint,
    bounds: Bounds,
}

impl Claim {
    fn new(from: f64, to: f64, shape: Footprint) -> Self {
        Self {
            from,
            to,
            shape,
            bounds: Bounds::of(&shape),
        }
    }
}

/// Neighbouring claims of one vehicle, so that most others can be skipped at once.
#[derive(Debug, Clone)]
struct Passage {
    vehicle: u32,
    from: f64,
    /// Endless as long as the departure is not planned.
    to: f64,
    bounds: Bounds,
    /// Its claims in the list of its trip.
    claims: Range<u32>,
    trip: u32,
}

impl Passage {
    fn claims(&self) -> Range<usize> {
        self.claims.start as usize..self.claims.end as usize
    }
}

/// Ground used by a trip, in short pieces of time.
#[derive(Debug, Clone, Default)]
struct Trip {
    /// Every passage with the column and the row of the cell where it starts.
    passages: Vec<((usize, usize), Passage)>,
    claims: Vec<Claim>,
}

impl Trip {
    /// Adds a claim to the last passage, or starts the next one in another cell.
    fn add(&mut self, vehicle: usize, claim: Claim) {
        let cell = cell(claim.shape.x, claim.shape.z);
        let index = self.claims.len() as u32;
        self.claims.push(claim);
        match self.passages.last_mut() {
            Some((place, last)) if *place == cell => {
                last.bounds = last.bounds.with(claim.bounds);
                last.to = last.to.max(claim.to);
                last.claims.end = index + 1;
            }
            _ => self.passages.push((
                cell,
                Passage {
                    vehicle: vehicle as u32,
                    from: claim.from,
                    to: claim.to,
                    bounds: claim.bounds,
                    claims: index..index + 1,
                    trip: 0,
                },
            )),
        }
    }

    fn append(&mut self, other: Self) {
        let offset = self.claims.len() as u32;
        self.claims.extend(other.claims);
        for (cell, mut passage) in other.passages {
            passage.claims = passage.claims.start + offset..passage.claims.end + offset;
            self.passages.push((cell, passage));
        }
    }

    fn postpone(&mut self, delay: f64) {
        for (_, passage) in &mut self.passages {
            passage.from += delay;
            passage.to += delay;
        }
        for claim in &mut self.claims {
            claim.from += delay;
            claim.to += delay;
        }
    }
}

/// Delays of a passage with which it meets another one, from and to.
fn conflict(
    own: &[Claim],
    other: &[Claim],
    passage: &Passage,
    earliest: f64,
) -> Option<(f64, f64)> {
    let mut hull = (f64::INFINITY, f64::NEG_INFINITY);
    for own in own {
        if !own.bounds.overlap(&passage.bounds) {
            continue;
        }
        for claim in other {
            if !claim.bounds.overlap(&own.bounds) {
                continue;
            }
            let (from, to) = (claim.from - own.to - GAP, claim.to - own.from + GAP);
            let known = hull.0 <= from && to <= hull.1;
            if to > earliest && !known && claim.shape.touches(&own.shape) {
                hull = (hull.0.min(from), hull.1.max(to));
            }
        }
    }
    (hull.0 < hull.1).then_some((hull.0, hull.1 + 0.01))
}

const CELL: f64 = 24.0;
/// No claim reaches further than this from its middle.
const REACH: f64 = 9.5;
const COLUMNS: usize = 100;
const ROWS: usize = 46;

/// Who uses which ground at which time.
#[derive(Debug, Clone)]
pub struct Traffic {
    cells: Vec<Vec<Passage>>,
    /// Claims of every trip. Trips of the past are empty.
    trips: Vec<Vec<Claim>>,
    /// Trips that are not over yet, with their end.
    current: Vec<(usize, f64)>,
    /// Vehicles without a planned departure and the cells they stand in.
    staying: Vec<(u32, usize)>,
    cleaned: f64,
}

fn cell(x: f64, z: f64) -> (usize, usize) {
    let index = |value: f64, count: usize| ((value / CELL).max(0.0) as usize).min(count - 1);
    (index(x + FAR + CELL, COLUMNS), index(z + CELL, ROWS))
}

/// Ground used by a trip.
fn ground(vehicle: usize, build: Build, keys: &[Key]) -> Trip {
    let bends: Vec<(f64, f64)> = match build {
        Build::Truck => keys
            .windows(2)
            .map(|pair| bend(&pair[0], &pair[1]))
            .collect(),
        _ => Vec::new(),
    };
    // Trailer and tractor are in different cells at times, so each has its own list.
    let (mut trip, mut tractor) = (Trip::default(), Trip::default());
    // Enough for most trips, so that the lists rarely grow.
    trip.claims.reserve(512);
    for (index, pair) in keys.windows(2).enumerate() {
        let (a, b) = (pair[0], pair[1]);
        let way = (b.at.x - a.at.x).distance(b.at.z - a.at.z);
        let turn = (b.heading - a.heading).abs();
        let steps = (way / 3.0).max(turn / 0.12).ceil().max(1.0);
        let straight = a.heading.sine_cosine();
        for step in 0..steps as usize {
            let time = |part: f64| a.t + (b.t - a.t) * (step as f64 + part) / steps;
            let t = time(0.5);
            let (first, second) = if a.t <= t && t < b.t {
                let share = (t - a.t) / (b.t - a.t);
                let at = between(&a, &b, share);
                let direction = |heading: f64| {
                    if heading == a.heading {
                        straight
                    } else {
                        heading.sine_cosine()
                    }
                };
                let ahead = direction(at.heading);
                let front = match build {
                    Build::Truck => {
                        direction(at.heading + joint(bends.len(), index, share, |i| bends[i]))
                    }
                    _ => ahead,
                };
                shapes(build, at.at, ahead, front)
            } else {
                // A part without a duration.
                let list = footprints(build, keys, t);
                (list[0], list.get(1).copied())
            };
            let claim = |shape: Footprint| {
                let claimed = shape.grown(way / steps / 2.0 + SPACE, SPACE);
                Claim::new(time(0.0), time(1.0), claimed)
            };
            trip.add(vehicle, claim(first));
            if let Some(second) = second {
                tractor.add(vehicle, claim(second));
            }
        }
    }
    trip.append(tractor);
    trip
}

impl Default for Traffic {
    fn default() -> Self {
        Self {
            cells: vec![Vec::new(); COLUMNS * ROWS],
            trips: Vec::new(),
            current: Vec::new(),
            staying: Vec::new(),
            cleaned: 0.0,
        }
    }
}

impl Traffic {
    /// Forgets the past.
    pub fn clean(&mut self, now: f64) {
        if now < self.cleaned + 20.0 {
            return;
        }
        self.cleaned = now;
        for passages in &mut self.cells {
            passages.retain(|passage| passage.to > now - 5.0);
        }
        let trips = &mut self.trips;
        self.current.retain(|&(trip, end)| {
            let needed = end > now - 5.0;
            if !needed {
                trips[trip] = Vec::new();
            }
            needed
        });
    }

    /// Calls `visit` for passages of others in the way of `own` that start before `latest`.
    fn near<'a>(&'a self, own: &Passage, latest: f64, mut visit: impl FnMut(&'a Passage)) {
        // The middle of every claim is in the cell of its passage.
        let Bounds { low, high } = own.bounds;
        let (left, front) = cell(low[0] - REACH, low[1] - REACH);
        let (right, back) = cell(high[0] + REACH, high[1] + REACH);
        for row in front..=back {
            for column in left..=right {
                for other in &self.cells[row * COLUMNS + column] {
                    if other.from > latest {
                        break;
                    }
                    if other.to > own.from - GAP
                        && other.bounds.overlap(&own.bounds)
                        && other.vehicle != own.vehicle
                        && other.to.is_finite()
                    {
                        visit(other);
                    }
                }
            }
        }
    }

    /// Reserves the ground of a trip.
    fn add(&mut self, trip: Trip) {
        let mut end = 0.0_f64;
        for ((column, row), mut passage) in trip.passages {
            end = end.max(passage.to);
            let index = row * COLUMNS + column;
            if passage.to == f64::INFINITY {
                self.staying.push((passage.vehicle, index));
            }
            passage.trip = self.trips.len() as u32;
            // Ordered by time, so that `near` can stop early.
            let cell = &mut self.cells[index];
            let place = cell.partition_point(|other| other.from <= passage.from);
            cell.insert(place, passage);
        }
        self.current.push((self.trips.len(), end));
        self.trips.push(trip.claims);
    }

    fn claims(&self, passage: &Passage) -> &[Claim] {
        &self.trips[passage.trip as usize][passage.claims()]
    }

    /// Seconds a trip has to wait until nobody is in its way, and until nobody needs the place
    /// at its end any more. Vehicles without a planned departure do not count, they stand
    /// beside the lanes.
    fn delay(&self, trip: &Trip, goal: &Trip) -> f64 {
        let mut delay: f64 = 0.0;
        for (_, own) in &goal.passages {
            let place = goal.claims[own.claims.start as usize].shape;
            self.near(own, f64::INFINITY, |other| {
                for claim in self.claims(other) {
                    if claim.shape.touches(&place) {
                        delay = delay.max(claim.to + GAP - own.from);
                    }
                }
            });
        }
        let earliest = delay;
        // Delays that do not work, from and to.
        let mut blocked: Vec<(f64, f64)> = Vec::new();
        // Most passages only matter for a longer delay than necessary. They are looked up in
        // steps of the delay, from `done` to `limit`, and never compared if it stays shorter.
        let (mut done, mut limit) = (f64::NEG_INFINITY, delay);
        loop {
            for (_, own) in &trip.passages {
                let claims = &trip.claims[own.claims()];
                self.near(own, limit + own.to + GAP, |other| {
                    let from = other.from - own.to - GAP;
                    if from > done && from <= limit && other.to - own.from + GAP > delay {
                        match conflict(claims, self.claims(other), other, earliest) {
                            Some((from, to)) if from <= delay => delay = delay.max(to),
                            later => blocked.extend(later),
                        }
                    }
                });
            }
            while let Some((_, to)) = blocked
                .iter()
                .find(|(from, to)| *from <= delay && *to > delay)
            {
                delay = *to;
            }
            if delay <= limit {
                return delay;
            }
            (done, limit) = (limit, delay + LOOK_AHEAD);
        }
    }

    /// Plans a trip that starts at `from.t` or later, reserves its way and the place at its
    /// end. The first key frame is the departure.
    pub fn plan(&mut self, vehicle: usize, build: Build, from: Key, route: &Route) -> Vec<Key> {
        let mut keys = follow(build, from, route);
        let mut trip = ground(vehicle, build, &keys);
        let mut goal = stay(vehicle, build, &keys);
        let delay = self.delay(&trip, &goal);
        for key in &mut keys {
            key.t += delay;
        }
        self.leave(vehicle, keys[0].t);
        trip.postpone(delay);
        goal.postpone(delay);
        self.add(trip);
        self.add(goal);
        keys
    }

    /// Reserves the way of a finished trip with all its stops. Returns the seconds it has to wait
    /// before. The places at both ends must be beside the ways of all others.
    pub fn reserve(&mut self, vehicle: usize, build: Build, keys: &[Key]) -> f64 {
        let mut trip = ground(vehicle, build, keys);
        let delay = self.delay(&trip, &Trip::default());
        trip.postpone(delay);
        self.add(trip);
        delay
    }

    /// A vehicle stands at the end of its path from now on.
    pub fn stay(&mut self, vehicle: usize, build: Build, keys: &[Key]) {
        self.add(stay(vehicle, build, keys));
    }

    /// Ends the stay of a vehicle at its place.
    pub fn leave(&mut self, vehicle: usize, t: f64) {
        let (cells, trips, current) = (&mut self.cells, &mut self.trips, &mut self.current);
        self.staying.retain(|&(staying, index)| {
            if staying as usize != vehicle {
                return true;
            }
            for passage in &mut cells[index] {
                if passage.vehicle == staying && passage.to == f64::INFINITY {
                    passage.to = t;
                    for claim in &mut trips[passage.trip as usize][passage.claims()] {
                        claim.to = t;
                    }
                    for (trip, end) in current.iter_mut() {
                        if *trip == passage.trip as usize {
                            *end = t;
                        }
                    }
                }
            }
            false
        });
    }
}

/// The place at the end of a path, without an end.
fn stay(vehicle: usize, build: Build, keys: &[Key]) -> Trip {
    let from = keys[keys.len() - 1].t;
    let mut trip = Trip::default();
    let mut tractor = Trip::default();
    for (list, shape) in
        [&mut trip, &mut tractor]
            .into_iter()
            .zip(footprints(build, keys, f64::INFINITY))
    {
        let claim = Claim::new(from, f64::INFINITY, shape.grown(SPACE, SPACE));
        list.add(vehicle, claim);
    }
    trip.append(tractor);
    trip
}
