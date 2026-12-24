//! Everything behind the yard: gate, trucks, customs, railway and warehouse.

use super::{
    ALONG, Crane, HOUR, INLAND, Key, LAND_END, MoveKind, Place, Simulator, Source, VEHICLE_SPEED,
    as_load, drive,
};
use crate::container::{Container, ContainerSize, Departure};
use crate::geometry::{
    FAR, GATE, INSPECTION_DOORS, INSPECTION_Z, LANES_IN, LANES_OUT, LOAD_HEIGHT, Point, RAIL_LANE,
    RESULT_BAYS, RESULT_Z, SCANNER, SCANNER_LANE, TRACKS, TRAIN, WAGON, WAGON_HEIGHT,
    WAREHOUSE_DOCK, WAREHOUSE_DOORS,
};
use crate::journey::{Check, Origin, Stage, Trade};
use crate::layout::Slot;

/// Trucks scan at the gate portal, then number, seal and papers are compared.
const GATE_IN: f64 = 45.0;
const GATE_OUT: f64 = 20.0;
/// Time in the X-ray tunnel and until the picture is assessed.
const SCAN: f64 = 100.0;
const RESULT: (u32, u32) = (300, 720);
const INSPECTION: (u32, u32) = (1500, 3000);
pub const WAGONS: usize = 22;
const TRAIN_SPEED: f64 = 5.0;
const RAIL_CRANE_HEIGHT: f64 = 11.0;
/// Trucks per hour that bring a container.
const DELIVERIES: f64 = 20.0;

#[derive(Debug, Clone, Copy)]
pub enum TruckJob {
    Bring(usize),
    Fetch(usize),
}

#[derive(Debug, Clone, Copy)]
pub enum RailJob {
    Unload(usize, usize),
    Load(usize),
}

/// A container on its way through customs.
#[derive(Debug, Clone, Copy)]
pub struct CustomsJob {
    container: usize,
    tractor: usize,
}

impl Simulator {
    // --- Road -----------------------------------------------------------------------------

    /// Path along the terminal road to a place next to it. With `along` the vehicle stops
    /// parallel to the road, otherwise it backs in with its cab pointing to the road.
    fn road_stops(&self, from: Key, x: f64, z: f64, along: bool) -> Vec<(f64, f64, f64)> {
        let road = self.geometry.road;
        let (dir, lane, heading) = if x > from.at.x {
            (1.0, road + LANES_IN[0], ALONG)
        } else {
            (-1.0, road + LANES_OUT[0], -ALONG)
        };
        let mut stops = Vec::new();
        if from.at.z < road - 10.0 {
            stops.push((from.at.x, road - 14.0, INLAND));
        } else if dir < 0.0 {
            // Turn on the road behind the railway lane.
            stops.push((from.at.x + 14.0, road + 12.0, ALONG));
        }
        stops.push((from.at.x + dir * 10.0, lane, heading));
        if along {
            stops.push((x - dir * 34.0, lane, heading));
            stops.push((x - 16.0, z, ALONG));
        } else {
            stops.push((x + dir * 8.0, lane, heading));
            stops.push((x, road - 14.0, INLAND));
        }
        stops.push((x, z, if along { ALONG } else { INLAND }));
        stops
    }

    fn tractor_last(&self, tractor: usize) -> Key {
        let keys = &self.day.tractors[tractor];
        keys[keys.len() - 1]
    }

    /// The tractor that can be at `x` first.
    fn nearest_tractor(&self, x: f64, now: f64) -> usize {
        let cost = |tractor: usize| {
            let last = self.tractor_last(tractor);
            last.t.max(now) + (last.at.x - x).abs() / VEHICLE_SPEED
        };
        (0..self.day.tractors.len())
            .filter(|&i| !self.busy_tractors[i])
            .min_by(|&a, &b| cost(a).total_cmp(&cost(b)))
            .unwrap_or(0)
    }

    fn hold_tractor(&mut self, tractor: usize, until: f64) {
        let last = self.tractor_last(tractor);
        if until > last.t {
            self.day.tractors[tractor].push(Key { t: until, ..last });
        }
    }

    fn drive_tractor(&mut self, tractor: usize, stops: &[(f64, f64, f64)]) -> Vec<Key> {
        let path = drive(self.tractor_last(tractor), stops);
        self.day.tractors[tractor].extend(path.iter().copied());
        path
    }

    fn tractor_to(&mut self, tractor: usize, x: f64, z: f64, along: bool) -> Vec<Key> {
        let stops = self.road_stops(self.tractor_last(tractor), x, z, along);
        self.drive_tractor(tractor, &stops)
    }

    /// Fetches a container from the yard with a tractor. Returns the path of the container so
    /// far and the tractor that is ready to leave.
    fn fetch_from_yard(&mut self, container: usize, slot: Slot, now: f64) -> (usize, Vec<Key>) {
        self.clear_above(slot, now);
        let block = usize::from(slot.block);
        let lane = self.free_lane(block, LAND_END);
        let at = self.transfer_point(block, lane, LAND_END);
        let tractor = self.nearest_tractor(at.x, now);
        self.hold_tractor(tractor, now);
        let trip = drive(
            self.tractor_last(tractor),
            &self.road_stops(self.tractor_last(tractor), at.x, at.z, false),
        );
        let arrival = trip[trip.len() - 1].t;
        // Wait outside while another vehicle uses the lane.
        let late = (self.lanes[block][LAND_END][lane] - arrival).max(0.0);
        let leave = self.tractor_last(tractor).t + late;
        self.hold_tractor(tractor, leave);
        self.tractor_to(tractor, at.x, at.z, false);
        let ready = self.tractor_last(tractor).t;
        let keys = self.retrieve(container, slot, lane, LAND_END, now, ready);
        let loaded = self.block_cranes[block].free().max(ready);
        self.hold_tractor(tractor, loaded);
        self.lanes[block][LAND_END][lane] = loaded + 8.0;
        (tractor, keys)
    }

    /// Brings a container that stands on a tractor into the yard.
    fn bring_to_yard(
        &mut self,
        container: usize,
        tractor: usize,
        keys: &mut Vec<Key>,
        block: Option<usize>,
    ) -> Place {
        let (block, lane) = match block {
            Some(block) => (block, self.free_lane(block, LAND_END)),
            None => {
                let x = self.tractor_last(tractor).at.x;
                self.choose_block(LAND_END, container, x)
            }
        };
        let at = self.transfer_point(block, lane, LAND_END);
        let from = self.tractor_last(tractor);
        let trip = drive(from, &self.road_stops(from, at.x, at.z, false));
        let late = self.lanes[block][LAND_END][lane] - trip[trip.len() - 1].t;
        if late > 0.0 {
            self.hold_tractor(tractor, from.t + late);
            keys.extend(as_load(&[self.tractor_last(tractor)]));
        }
        keys.extend(as_load(&self.tractor_to(tractor, at.x, at.z, false)));
        let (lifted, place) = self.store(container, block, lane, LAND_END, keys);
        self.hold_tractor(tractor, lifted);
        self.lanes[block][LAND_END][lane] = lifted + 8.0;
        place
    }

    // --- Trucks and gate ------------------------------------------------------------------

    pub(super) fn plan_trucks(&mut self, yard: &[Container]) {
        for (index, container) in yard.iter().enumerate() {
            let hour = f64::from(container.departs_in_hours) * HOUR;
            if container.departure == Departure::Truck && hour <= self.duration + HOUR {
                let t = hour - self.seconds(0, 3599);
                self.add_truck(TruckJob::Fetch(index), t);
            }
        }
        for _ in 0..(self.duration / HOUR * DELIVERIES) as u32 {
            let truck = self.truck_jobs.len();
            let container = self.arrival(Departure::Ship, Origin::Truck, Place::Truck { truck });
            let t = self.seconds(30, self.duration as u32);
            self.add_truck(TruckJob::Bring(container), t);
        }
    }

    fn add_truck(&mut self, job: TruckJob, t: f64) {
        let index = self.truck_jobs.len();
        self.truck_jobs.push(job);
        self.day.trucks.push(Vec::new());
        self.schedule(t, Source::Truck { index });
    }

    /// Path from outside through the gate to a transfer lane.
    fn truck_in(&self, x: f64, gate: usize, start: f64) -> Vec<Key> {
        let road = self.geometry.road;
        let own = road + LANES_IN[gate];
        let first = Key {
            t: start,
            at: Point {
                x: -FAR,
                y: 0.0,
                z: road + LANES_IN[0],
            },
            heading: ALONG,
        };
        let mut keys = vec![first];
        let open = [
            (GATE - 130.0, road + LANES_IN[0], ALONG),
            (GATE - 85.0, own, ALONG),
            (GATE, own, ALONG),
        ];
        keys.extend(drive(first, &open));
        let stopped = keys[keys.len() - 1];
        let checked = Key {
            t: stopped.t + GATE_IN,
            ..stopped
        };
        keys.push(checked);
        let inside = [
            (GATE + 25.0, own, ALONG),
            (GATE + 60.0, road + LANES_IN[0], ALONG),
            (x + 8.0, road + LANES_IN[0], ALONG),
            (x, road - 14.0, INLAND),
            (x, self.geometry.landside, INLAND),
        ];
        keys.extend(drive(checked, &inside));
        keys
    }

    fn truck_out(&self, from: Key, gate: usize) -> Vec<Key> {
        let road = self.geometry.road;
        let (lane, own) = (road + LANES_OUT[0], road + LANES_OUT[gate]);
        let mut keys = drive(
            from,
            &[
                (from.at.x, road - 14.0, INLAND),
                (from.at.x - 10.0, lane, -ALONG),
                (GATE + 60.0, lane, -ALONG),
                (GATE + 25.0, own, -ALONG),
                (GATE, own, -ALONG),
            ],
        );
        let stopped = keys[keys.len() - 1];
        let checked = Key {
            t: stopped.t + GATE_OUT,
            ..stopped
        };
        keys.push(checked);
        let outside = [
            (GATE - 85.0, own, -ALONG),
            (GATE - 130.0, lane, -ALONG),
            (-FAR, lane, -ALONG),
        ];
        keys.extend(drive(checked, &outside));
        keys
    }

    pub(super) fn truck_job(&mut self, index: usize, now: f64) {
        let job = self.truck_jobs[index];
        let (block, lane) = match job {
            TruckJob::Bring(container) => self.choose_block(LAND_END, container, GATE),
            TruckJob::Fetch(container) => {
                let released = self.records[container].time(Stage::Released);
                let Some(slot) = self.slots[container] else {
                    return;
                };
                if self.records[container].trade == Trade::Import
                    && released.is_none_or(|t| t > now)
                {
                    // Without a release the truck comes later.
                    self.schedule(now + 0.5 * HOUR, Source::Truck { index });
                    return;
                }
                let block = usize::from(slot.block);
                (block, self.free_lane(block, LAND_END))
            }
        };
        let x = self.transfer_point(block, lane, LAND_END).x;
        let gate = (0..LANES_IN.len())
            .min_by(|&a, &b| self.gate_in[a].total_cmp(&self.gate_in[b]))
            .unwrap_or(0);
        // A truck enters when the gate and its lane will be free on arrival.
        let trip = self.truck_in(x, gate, 0.0);
        let enter = now
            .max(self.gate_in[gate] - trip[3].t)
            .max(self.lanes[block][LAND_END][lane] - trip[trip.len() - 1].t);
        let mut track = self.truck_in(x, gate, enter);
        let entered = track[4].t;
        self.gate_in[gate] = entered + 8.0;
        let docked = track[track.len() - 1];
        let gate = index % LANES_OUT.len();
        match job {
            TruckJob::Bring(container) => {
                let mut keys: Vec<Key> = as_load(&track).collect();
                let (lifted, place) = self.store(container, block, lane, LAND_END, &mut keys);
                track.push(Key {
                    t: lifted,
                    ..docked
                });
                let record = &mut self.records[container];
                record.mark(Stage::GateIn, entered);
                record.mark(Stage::Weighed, entered);
                record.mark(Stage::Checked, entered);
                let from = Place::Truck { truck: index };
                self.push_move(MoveKind::Delivery, container, from, place, keys);
            }
            TruckJob::Fetch(container) => {
                let Some(slot) = self.slots[container] else {
                    return;
                };
                self.clear_above(slot, now);
                let mut keys = self.retrieve(container, slot, lane, LAND_END, now, docked.t);
                let loaded = self.block_cranes[block].free().max(docked.t);
                let leave = Key {
                    t: loaded,
                    ..docked
                };
                track.push(leave);
                let out = self.truck_out(leave, gate);
                self.records[container].mark(Stage::PickedUp, loaded);
                self.records[container].mark(Stage::GateOut, out[5].t);
                keys.extend(as_load(&[leave]));
                keys.extend(as_load(&out));
                let to = Place::Truck { truck: index };
                self.push_move(MoveKind::Pickup, container, Place::Yard { slot }, to, keys);
            }
        }
        let leave = track[track.len() - 1];
        self.lanes[block][LAND_END][lane] = leave.t + 8.0;
        track.extend(self.truck_out(leave, gate));
        self.day.trucks[index] = track;
    }

    // --- Customs --------------------------------------------------------------------------

    /// Brings a container through the X-ray tunnel and, if needed, to the inspection hall.
    pub(super) fn customs_job(&mut self, container: usize, now: f64) {
        let Some(slot) = self.slots[container] else {
            return;
        };
        let inspection = self.records[container].check == Check::Inspection;
        let (bays, z): (&[f64], f64) = if inspection {
            (&INSPECTION_DOORS, INSPECTION_Z)
        } else {
            (&RESULT_BAYS, RESULT_Z)
        };
        let offset = if inspection { RESULT_BAYS.len() } else { 0 };
        let bay = (0..bays.len())
            .min_by(|&a, &b| {
                self.customs_bays[offset + a].total_cmp(&self.customs_bays[offset + b])
            })
            .unwrap_or(0);
        // All bays are taken or too many vehicles are on the road: try again later.
        let free = self.customs_bays[offset + bay].max(self.scanner - 240.0);
        if free > now + 120.0 {
            self.schedule(free.min(now + HOUR), Source::Customs { container });
            return;
        }
        let (tractor, mut keys) = self.fetch_from_yard(container, slot, now);
        let from = self.tractor_last(tractor);
        let road = self.geometry.road;
        let way = [
            (from.at.x, road - 14.0, INLAND),
            (from.at.x + 10.0, road + LANES_IN[0], ALONG),
            (SCANNER[0] - 22.0, road + LANES_IN[0], ALONG),
            (SCANNER[0] - 16.0, road - 10.0, ALONG * 2.0),
            (SCANNER[0] - 16.0, SCANNER_LANE + 8.0, ALONG * 2.0),
            (SCANNER[0] - 8.0, SCANNER_LANE, ALONG),
        ];
        keys.extend(as_load(&self.drive_tractor(tractor, &way)));
        let start = self.scanner.max(self.tractor_last(tractor).t);
        self.hold_tractor(tractor, start);
        let waiting = self.tractor_last(tractor);
        let scanned = Key {
            t: start + SCAN,
            at: Point {
                x: SCANNER[1] + 8.0,
                ..waiting.at
            },
            heading: ALONG,
        };
        self.day.tractors[tractor].push(scanned);
        keys.extend(as_load(&[waiting, scanned]));
        self.scanner = scanned.t + 5.0;
        let x = bays[bay];
        let park = [
            (x, SCANNER_LANE, ALONG),
            (x + 7.0, SCANNER_LANE + 2.0, ALONG),
            (x, SCANNER_LANE - 8.0, INLAND),
            (x, z, INLAND),
        ];
        keys.extend(as_load(&self.drive_tractor(tractor, &park)));
        let parked = self.tractor_last(tractor).t;
        let picture = parked + self.seconds(RESULT.0, RESULT.1);
        self.records[container].mark(Stage::Xray, picture);
        let mut done = picture;
        if inspection {
            done += self.seconds(INSPECTION.0, INSPECTION.1);
            self.records[container].mark(Stage::Inspected, done);
        }
        self.records[container].mark(Stage::Cleared, done + 60.0);
        self.release(container, done + 60.0);
        self.customs_bays[offset + bay] = done + 90.0;
        let to = self.area(tractor);
        self.push_move(MoveKind::Customs, container, Place::Yard { slot }, to, keys);
        self.busy_tractors[tractor] = true;
        let index = self.customs_jobs.len();
        self.customs_jobs.push(CustomsJob { container, tractor });
        self.schedule(done + 60.0, Source::CustomsDone { index });
    }

    fn area(&self, tractor: usize) -> Place {
        let last = self.tractor_last(tractor);
        Place::Area {
            at: Point {
                y: LOAD_HEIGHT,
                ..last.at
            },
            heading: last.heading,
        }
    }

    /// Back to the yard after the check.
    pub(super) fn customs_done(&mut self, index: usize, now: f64) {
        let CustomsJob { container, tractor } = self.customs_jobs[index];
        let from = self.area(tractor);
        self.hold_tractor(tractor, now);
        let mut keys: Vec<Key> = as_load(&[self.tractor_last(tractor)]).collect();
        let place = self.bring_to_yard(container, tractor, &mut keys, None);
        self.busy_tractors[tractor] = false;
        self.push_move(MoveKind::Customs, container, from, place, keys);
    }

    // --- Warehouse ------------------------------------------------------------------------

    /// Brings the next container to a door of the warehouse.
    pub(super) fn warehouse_job(&mut self, door: usize, now: f64) {
        let next = self
            .unpack
            .iter()
            .position(|&c| self.slots[c].is_some() && self.is_released(c, now));
        let Some(position) = next.filter(|_| self.day.warehouse.has_space()) else {
            self.schedule(now + HOUR, Source::Door { door });
            return;
        };
        let container = self.unpack.remove(position);
        let Some(slot) = self.slots[container] else {
            return;
        };
        let (tractor, mut keys) = self.fetch_from_yard(container, slot, now);
        keys.extend(as_load(&self.tractor_to(
            tractor,
            WAREHOUSE_DOORS[door],
            WAREHOUSE_DOCK,
            false,
        )));
        let to = self.area(tractor);
        self.push_move(
            MoveKind::Warehouse,
            container,
            Place::Yard { slot },
            to,
            keys,
        );
        let start = self.tractor_last(tractor).t + 180.0;
        let (goods, port) = (self.records[container].goods, self.records[container].port);
        let empty = self
            .day
            .warehouse
            .unpack(container, door, start, goods, port, &mut self.rng);
        self.records[container].mark(Stage::Unpacked, empty);
        self.busy_tractors[tractor] = true;
        let index = self.customs_jobs.len();
        self.customs_jobs.push(CustomsJob { container, tractor });
        self.schedule(empty + 120.0, Source::Unpacked { index, door });
    }

    /// The empty container goes to the depot.
    pub(super) fn unpacked(&mut self, index: usize, door: usize, now: f64) {
        let CustomsJob { container, tractor } = self.customs_jobs[index];
        let from = self.area(tractor);
        self.hold_tractor(tractor, now);
        let mut keys: Vec<Key> = as_load(&[self.tractor_last(tractor)]).collect();
        let depot = self.depot(container);
        let place = self.bring_to_yard(container, tractor, &mut keys, depot);
        self.busy_tractors[tractor] = false;
        self.records[container].mark(Stage::Depot, keys[keys.len() - 1].t);
        self.push_move(MoveKind::Warehouse, container, from, place, keys);
        let pause = self.seconds(300, 1500);
        self.schedule(now + pause, Source::Door { door });
    }

    // --- Railway --------------------------------------------------------------------------

    pub(super) fn train(&mut self, track: usize, now: f64) {
        let index = self.day.trains.len();
        let first = index < 2;
        let arrives = if first { -600.0 } else { now };
        let z = self.geometry.road + TRACKS[track];
        let key = |t, x| Key {
            t,
            at: Point { x, y: 0.0, z },
            heading: ALONG,
        };
        let halt = arrives + (FAR + 200.0 - TRAIN) / TRAIN_SPEED;
        self.day.trains.push(super::Train {
            number: format!("KW {}", 4101 + index * 2),
            arrives,
            halts: halt,
            departs: None,
            keys: vec![key(arrives, FAR + 200.0), key(halt, TRAIN)],
        });
        let mut jobs = [Vec::new(), Vec::new()];
        for wagon in 0..WAGONS {
            if self.rng.percent(38) {
                let at = wagon_cell(wagon);
                let from = Place::Train { train: index, at };
                let container = self.arrival(Departure::Ship, Origin::Rail, from);
                self.records[container].mark(Stage::RailIn, halt);
                self.records[container].mark(Stage::Weighed, halt + 120.0);
                self.records[container].mark(Stage::Checked, halt + 120.0);
                jobs[wagon * 2 / WAGONS].push(RailJob::Unload(container, wagon));
            }
            // The same wagon can take another container afterwards.
            if self.rng.percent(55) {
                jobs[wagon * 2 / WAGONS].push(RailJob::Load(wagon));
            }
        }
        for list in &mut jobs {
            list.sort_by_key(|job| matches!(job, RailJob::Unload(..)));
        }
        self.rail_jobs.push(jobs);
        for side in 0..2 {
            self.schedule(halt + 90.0, Source::Rail { train: index, side });
        }
    }

    fn rail_lane(&self, x: f64) -> Point {
        Point {
            x,
            y: LOAD_HEIGHT,
            z: self.geometry.road + RAIL_LANE,
        }
    }

    pub(super) fn rail_job(&mut self, train: usize, side: usize, now: f64) {
        let Some(job) = self.rail_jobs[train][side].pop() else {
            self.train_done(train, now);
            return;
        };
        let halt = self.day.trains[train].keys[1].at;
        let at_wagon = |wagon: usize| {
            let cell = wagon_cell(wagon);
            Point {
                x: halt.x + cell.x,
                y: cell.y,
                z: halt.z,
            }
        };
        match job {
            RailJob::Unload(container, wagon) => {
                let from = at_wagon(wagon);
                let lane = self.rail_lane(from.x);
                let tractor = self.nearest_tractor(lane.x, now);
                self.hold_tractor(tractor, now);
                self.tractor_to(tractor, lane.x, lane.z, true);
                let ready = self.tractor_last(tractor).t;
                let pick = self.rail_cranes[side].reach(from, (ready - 45.0).max(now));
                self.rail_cranes[side].approach(from, pick);
                let mut keys = self.rail_cranes[side].carry(lane, ALONG, ready);
                self.hold_tractor(tractor, self.rail_cranes[side].free());
                let place = self.bring_to_yard(container, tractor, &mut keys, None);
                let from = Place::Train {
                    train,
                    at: wagon_cell(wagon),
                };
                self.push_move(MoveKind::Rail, container, from, place, keys);
            }
            RailJob::Load(wagon) => {
                let next = self
                    .rail_exits
                    .iter()
                    .position(|&c| self.slots[c].is_some() && self.is_released(c, now));
                if let Some(position) = next {
                    let container = self.rail_exits.remove(position);
                    if let Some(slot) = self.slots[container] {
                        let target = at_wagon(wagon);
                        let lane = self.rail_lane(target.x);
                        let (tractor, mut keys) = self.fetch_from_yard(container, slot, now);
                        keys.extend(as_load(&self.tractor_to(tractor, lane.x, lane.z, true)));
                        let arrival = self.tractor_last(tractor).t;
                        let pick = self.rail_cranes[side].reach(lane, arrival);
                        self.rail_cranes[side].approach(lane, pick);
                        let path = self.rail_cranes[side].carry(target, ALONG, 0.0);
                        self.hold_tractor(tractor, path[1].t);
                        keys.extend(path);
                        let end = keys[keys.len() - 1].t;
                        self.records[container].mark(Stage::OnTrain, end);
                        self.train_loads[train].push(container);
                        let to = Place::Train {
                            train,
                            at: wagon_cell(wagon),
                        };
                        self.push_move(MoveKind::Rail, container, Place::Yard { slot }, to, keys);
                    }
                }
            }
        }
        let next = (self.rail_cranes[side].free() - 60.0).max(now + 120.0);
        self.schedule(next, Source::Rail { train, side });
    }

    fn train_done(&mut self, train: usize, now: f64) {
        let done = self.rail_jobs[train].iter().all(Vec::is_empty);
        if !done || self.day.trains[train].departs.is_some() {
            return;
        }
        let free = self.rail_cranes.iter().map(Crane::free).fold(now, f64::max);
        let departs = free + 300.0;
        let info = &mut self.day.trains[train];
        info.departs = Some(departs);
        let halt = info.keys[1];
        info.keys.push(Key { t: departs, ..halt });
        info.keys.push(Key {
            t: departs + (FAR + 200.0 - TRAIN) / TRAIN_SPEED,
            at: Point {
                x: FAR + 200.0,
                ..halt.at
            },
            ..halt
        });
        for container in std::mem::take(&mut self.train_loads[train]) {
            self.records[container].mark(Stage::TrainLeft, departs);
        }
        let track = (0..TRACKS.len())
            .find(|&i| (self.geometry.road + TRACKS[i] - halt.at.z).abs() < 0.1)
            .unwrap_or(0);
        let pause = self.seconds(1800, 5400);
        self.schedule(departs + pause, Source::Train { track });
    }

    pub(super) fn new_rail_cranes(road: f64) -> Vec<Crane> {
        [150.0, -40.0]
            .map(|x| {
                let at = Point {
                    x,
                    y: RAIL_CRANE_HEIGHT,
                    z: road + RAIL_LANE,
                };
                Crane::new(at, RAIL_CRANE_HEIGHT, true, 2.0, 1.6)
            })
            .into()
    }

    // --- Papers ---------------------------------------------------------------------------

    /// The shipping line releases a container some time after customs.
    fn release(&mut self, container: usize, cleared: f64) {
        let t = cleared + self.seconds(300, 5400);
        self.records[container].mark(Stage::Released, t);
    }

    fn is_released(&self, container: usize, now: f64) -> bool {
        self.records[container]
            .time(Stage::Released)
            .is_some_and(|t| t <= now)
    }

    /// Papers after a container was put into the yard for the first time.
    pub(super) fn start_papers(&mut self, container: usize, stored: f64) {
        self.records[container].mark(Stage::Stored, stored);
        match self.records[container].trade {
            Trade::Import => {
                let declared = stored + self.seconds(300, 3600);
                let assessed = declared + self.seconds(120, 900);
                self.records[container].mark(Stage::Declared, declared);
                self.records[container].mark(Stage::Assessed, assessed);
                let check = match self.rng.range(1, 100) {
                    1..=12 => Check::Xray,
                    13..=17 => Check::Inspection,
                    _ => Check::None,
                };
                self.records[container].check = check;
                if check == Check::None {
                    let cleared = assessed + self.seconds(600, 7200);
                    self.records[container].mark(Stage::Cleared, cleared);
                    self.release(container, cleared);
                } else {
                    let start = assessed + self.seconds(600, 7200);
                    self.schedule(start, Source::Customs { container });
                }
                match self.records[container].departure {
                    Departure::Rail => self.rail_exits.push(container),
                    Departure::Warehouse => self.unpack.push(container),
                    _ => {}
                }
            }
            Trade::Export => {
                let t = stored + self.seconds(300, 5400);
                self.records[container].mark(Stage::ExportCleared, t);
            }
            Trade::Transshipment => {
                let t = stored + self.seconds(60, 1200);
                self.records[container].mark(Stage::Transit, t);
            }
            Trade::Empty | Trade::Through => {}
        }
    }

    /// Invents the past of a container that is in the yard when the day starts.
    pub(super) fn past(&mut self, index: usize, container: &Container) {
        let stored = -self.seconds(9 * 3600, 80 * 3600);
        let leaves = f64::from(container.departs_in_hours) * HOUR;
        let origin = self.records[index].origin;
        let trade = self.records[index].trade;
        let record = &mut self.records[index];
        match origin {
            Origin::Ship => record.mark(Stage::Discharged, stored - 900.0),
            Origin::Truck => record.mark(Stage::GateIn, stored - 700.0),
            Origin::Rail => record.mark(Stage::RailIn, stored - 1500.0),
        }
        record.mark(Stage::Weighed, stored - 600.0);
        record.mark(Stage::Checked, stored - 300.0);
        record.mark(Stage::Stored, stored);
        match trade {
            Trade::Import => {
                let declared = stored + self.seconds(600, 7200);
                let assessed = declared + self.seconds(120, 1800);
                self.records[index].mark(Stage::Declared, declared);
                self.records[index].mark(Stage::Assessed, assessed);
                let enough_time = leaves > 7.0 * HOUR;
                if enough_time && self.rng.percent(5) {
                    self.records[index].check = if self.rng.percent(28) {
                        Check::Inspection
                    } else {
                        Check::Xray
                    };
                    let latest = (leaves - 6.0 * HOUR).min(22.0 * HOUR);
                    let t = self.seconds(60, latest as u32);
                    self.schedule(t, Source::Customs { container: index });
                } else {
                    let cleared = if enough_time && self.rng.percent(12) {
                        self.seconds(300, ((leaves - 5.0 * HOUR) as u32).min(100_000))
                    } else {
                        assessed + self.seconds(600, 7200)
                    };
                    self.records[index].mark(Stage::Cleared, cleared);
                    self.release(index, cleared);
                }
            }
            Trade::Export => {
                let t = stored + self.seconds(600, 7200);
                self.records[index].mark(Stage::ExportCleared, t);
            }
            Trade::Transshipment => {
                let t = stored + self.seconds(60, 1800);
                self.records[index].mark(Stage::Transit, t);
            }
            Trade::Empty | Trade::Through => {}
        }
        // Announced abroad, weeks before a deep-sea ship arrives. Exports a few days before.
        let days = f64::from(self.rng.range(12, 34));
        self.records[index].mark(Stage::Announced, stored - days * 24.0 * HOUR);
        let filed = stored - self.seconds(5 * 3600, 60 * 3600);
        self.records[index].mark(Stage::ExportFiled, filed);
    }

    pub(super) fn random_size(&mut self, forty: u32) -> ContainerSize {
        if self.rng.percent(forty) {
            ContainerSize::Forty
        } else {
            ContainerSize::Twenty
        }
    }
}

/// Position of a container on a train, relative to the middle of the train.
fn wagon_cell(wagon: usize) -> Point {
    Point {
        x: (wagon as f64 - (WAGONS as f64 - 1.0) / 2.0) * WAGON,
        y: WAGON_HEIGHT,
        z: 0.0,
    }
}
