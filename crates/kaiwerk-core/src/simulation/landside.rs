//! Everything behind the yard: gate, trucks, customs, railway and warehouse.

use super::{
    ALONG, Crane, HOUR, Key, LAND_END, LOCK, MoveKind, Place, Route, Simulator, Source,
    TRAIN_SERIALS, TRUCK_SERIALS, Target, VEHICLE_SPEED, Vehicle, as_load, half_turns, roads,
};
use crate::container::{Container, Departure};
use crate::geometry::{
    FAR, INSPECTION_DOORS, INSPECTION_Z, LANES_IN, LANES_OUT, LOAD_HEIGHT, Point, RAIL_LANE,
    RESULT_BAYS, RESULT_Z, TRACKS, TRAIN, WAGON, WAGON_HEIGHT, WAREHOUSE_DOCK, WAREHOUSE_DOORS,
};
use crate::journey::{Check, Origin, Stage, Trade};
use crate::layout::Slot;
use crate::rng::{Rng, Topic};

/// Trucks scan at the gate portal, then number, seal and papers are compared.
const GATE_IN: f64 = 45.0;
const GATE_OUT: f64 = 20.0;
/// Time in the X-ray tunnel and until the picture is assessed.
const SCAN: f64 = 100.0;
const RESULT: (u32, u32) = (300, 720);
const INSPECTION: (u32, u32) = (1500, 3000);
pub const WAGONS: usize = 40;
pub const RAIL_CRANES: usize = 4;
/// Order in which the tracks are used, with some free tracks between the trains.
pub const TRACK_ORDER: [usize; 6] = [1, 5, 7, 3, 0, 6];
/// Trains that arrive just before the day starts.
pub const EARLY_TRAINS: usize = 3;
/// Trains start and end so far away that the last wagon is out of sight.
const TRAIN_WAY: f64 = -FAR - 500.0;
const TRAIN_SPEED: f64 = 5.0;
/// Metres that a truck drives on the public road, around the pre-gate and through the entrance
/// until it reaches `x = 0`.
const TRUCK_WAY: f64 = 2520.0;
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
    /// Its bay, or the door of the warehouse.
    bay: usize,
    /// Turn between tractor and container.
    turn: f64,
}

impl Simulator<'_> {
    // --- Tractors -------------------------------------------------------------------------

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

    fn drive_tractor(&mut self, tractor: usize, route: &Route, earliest: f64) -> Vec<Key> {
        self.travel(Vehicle::Tractor(tractor), route, earliest)
    }

    /// From one place to another one.
    fn tractor_to(&mut self, tractor: usize, x: f64, z: f64, earliest: f64) -> Vec<Key> {
        let from = self.tractor_last(tractor).at;
        self.drive_tractor(tractor, &roads::drive((from.x, from.z), (x, z)), earliest)
    }

    fn tractor_to_rail(&mut self, tractor: usize, x: f64, earliest: f64) -> Vec<Key> {
        self.tractor_to(tractor, x, RAIL_LANE, earliest)
    }

    /// Back to its own parking place. Returns the time of the departure.
    fn park_tractor(&mut self, tractor: usize, earliest: f64) -> f64 {
        let [x, z] = self.geometry.depot[tractor];
        self.tractor_to(tractor, x, z, earliest)[0].t
    }

    /// Fetches a container from the yard with a tractor. Returns the path of the container so
    /// far and the tractor, which is ready to leave at the end of this path.
    fn fetch_from_yard(&mut self, container: usize, slot: Slot, now: f64) -> (usize, Vec<Key>) {
        self.clear_above(slot, now);
        let block = usize::from(slot.block);
        let lane = self.free_lane(block, LAND_END);
        let at = self.transfer_point(block, lane, LAND_END);
        let tractor = self.nearest_tractor(at.x, now);
        let ready = self.tractor_to(tractor, at.x, at.z, now);
        let ready = ready[ready.len() - 1].t;
        let keys = self.retrieve(container, slot, lane, LAND_END, now, ready);
        self.lanes[block][LAND_END][lane] = self.loaded(block, ready) + 8.0;
        (tractor, keys)
    }

    /// Time at which the block crane has let go of the container.
    fn loaded(&self, block: usize, ready: f64) -> f64 {
        self.block_cranes[block].free().max(ready)
    }

    /// Brings a container that stands on a tractor into the yard.
    fn bring_to_yard(
        &mut self,
        container: usize,
        tractor: usize,
        keys: &mut Vec<Key>,
        block: Option<usize>,
        (now, earliest): (f64, f64),
    ) -> Place {
        let x = self.tractor_last(tractor).at.x;
        let target = match block {
            Some(block) => self.target_in(&[block], LAND_END, container, x, now),
            None => self.choose_target(LAND_END, container, x, now),
        };
        let Target { block, lane, .. } = target;
        let at = self.transfer_point(block, lane, LAND_END);
        let ride = self.tractor_to(tractor, at.x, at.z, earliest);
        keys.extend(as_load(&ride, half_turns(&ride)));
        let (lifted, place) = self.store(container, target, LAND_END, keys);
        self.lanes[block][LAND_END][lane] = self.park_tractor(tractor, lifted) + 8.0;
        place
    }

    // --- Trucks and gate ------------------------------------------------------------------

    pub(super) fn plan_trucks(&mut self, yard: &[Container]) {
        for (index, container) in yard.iter().enumerate() {
            let hour = f64::from(container.departs_in_hours) * HOUR;
            if container.departure == Departure::Truck && hour <= self.duration + HOUR {
                let t = hour - self.rng.seconds(0, 3599);
                self.add_truck(TruckJob::Fetch(index), t);
            }
        }
        let mut rng = self.rng.clone();
        for number in 0..(self.duration / HOUR * DELIVERIES) as u32 {
            let truck = self.truck_jobs.len();
            let serial = TRUCK_SERIALS + number;
            let from = Place::Truck { truck };
            let container = self.arrival(&mut rng, serial, Departure::Ship, Origin::Truck, from);
            let t = rng.seconds(30, self.duration as u32);
            self.add_truck(TruckJob::Bring(container), t);
        }
    }

    fn add_truck(&mut self, job: TruckJob, t: f64) {
        let index = self.truck_jobs.len();
        self.truck_jobs.push(job);
        self.day.trucks.push(Vec::new());
        self.schedule(t, Source::Truck { index });
    }

    /// Drives into the picture, through the gate and backs into a lane of a block. Returns the
    /// time at which the gate opened.
    fn truck_in(&mut self, index: usize, to: Point, gate: usize, enter: f64) -> f64 {
        let truck = Vehicle::Truck(index);
        let (at, heading) = roads::appear();
        self.day.trucks[index] = vec![Key {
            t: enter,
            at,
            heading,
        }];
        let way = self.travel(truck, &roads::arrive(gate), enter);
        // The truck only appears when it starts to drive.
        self.day.trucks[index].retain(|key| key.t >= way[0].t);
        let checked = way[way.len() - 1].t + GATE_IN;
        let route = roads::gate_to_place(gate, (to.x, to.z));
        self.travel(truck, &route, checked)[0].t
    }

    /// Leaves through the gate. Returns the departure and the time at which the gate opened.
    fn truck_out(&mut self, index: usize, gate: usize, earliest: f64) -> (f64, f64) {
        let truck = Vehicle::Truck(index);
        let from = self.day.trucks[index][self.day.trucks[index].len() - 1].at;
        let route = roads::place_to_gate((from.x, from.z), gate);
        let way = self.travel(truck, &route, earliest);
        let checked = way[way.len() - 1].t + GATE_OUT;
        let out = self.travel(truck, &roads::leave(gate), checked);
        self.traffic.leave(truck.number(), out[out.len() - 1].t);
        (way[0].t, out[0].t)
    }

    pub(super) fn truck_job(&mut self, index: usize, now: f64) {
        let job = self.truck_jobs[index];
        let target = match job {
            TruckJob::Bring(container) => self.choose_target(LAND_END, container, LANES_IN[0], now),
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
                Target {
                    block,
                    lane: self.free_lane(block, LAND_END),
                    slot,
                }
            }
        };
        let Target { block, lane, .. } = target;
        let to = self.transfer_point(block, lane, LAND_END);
        let gate = (0..LANES_IN.len())
            .min_by(|&a, &b| self.gate_in[a].total_cmp(&self.gate_in[b]))
            .unwrap_or(0);
        // A truck comes when the lane at the block will be free on arrival.
        let trip = (to.x + TRUCK_WAY) / VEHICLE_SPEED + GATE_IN + 60.0;
        let enter = now.max(self.lanes[block][LAND_END][lane] - trip);
        let entered = self.truck_in(index, to, gate, enter);
        self.gate_in[gate] = entered + 8.0;
        let track = self.day.trucks[index].clone();
        let docked = track[track.len() - 1];
        let gate = index % LANES_OUT.len();
        let departed = match job {
            TruckJob::Bring(container) => {
                let mut keys: Vec<Key> = as_load(&track, half_turns(&track)).collect();
                let (lifted, place) = self.store(container, target, LAND_END, &mut keys);
                let record = &mut self.records[container];
                record.mark(Stage::GateIn, entered);
                record.mark(Stage::Weighed, entered);
                record.mark(Stage::Checked, entered);
                let from = Place::Truck { truck: index };
                self.push_move(MoveKind::Delivery, container, from, place, keys);
                self.truck_out(index, gate, lifted).0
            }
            TruckJob::Fetch(container) => {
                let Some(slot) = self.slots[container] else {
                    return;
                };
                self.clear_above(slot, now);
                let mut keys = self.retrieve(container, slot, lane, LAND_END, now, docked.t);
                let loaded = self.loaded(block, docked.t);
                let (departed, opened) = self.truck_out(index, gate, loaded);
                self.records[container].mark(Stage::PickedUp, loaded);
                self.records[container].mark(Stage::GateOut, opened);
                let way = &self.day.trucks[index][track.len()..];
                keys.extend(as_load(way, half_turns(&[docked])));
                let to = Place::Truck { truck: index };
                self.push_move(MoveKind::Pickup, container, Place::Yard { slot }, to, keys);
                departed
            }
        };
        self.lanes[block][LAND_END][lane] = departed + 8.0;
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
        if free > now {
            self.schedule(
                free.clamp(now + 60.0, now + 600.0),
                Source::Customs { container },
            );
            return;
        }
        let (tractor, mut keys) = self.fetch_from_yard(container, slot, now);
        let from = self.tractor_last(tractor).at;
        let loaded = keys[keys.len() - 1].t + LOCK;
        let turn = half_turns(&[self.tractor_last(tractor)]);
        for route in [
            roads::to_scanner((from.x, from.z), self.geometry.landside),
            roads::scan(SCAN),
            roads::from_scanner((bays[bay], z)),
        ] {
            let ride = self.drive_tractor(tractor, &route, loaded);
            keys.extend(as_load(&ride, turn));
        }
        self.scanner = self.tractor_last(tractor).t - 30.0;
        let parked = self.tractor_last(tractor).t;
        let mut rng = self.numbers(Topic::Customs, container);
        let picture = parked + rng.seconds(RESULT.0, RESULT.1);
        self.records[container].mark(Stage::Xray, picture);
        let mut done = picture;
        if inspection {
            done += rng.seconds(INSPECTION.0, INSPECTION.1);
            self.records[container].mark(Stage::Inspected, done);
        }
        self.records[container].mark(Stage::Cleared, done + 60.0);
        self.release(container, done + 60.0);
        // Free again when the tractor has left, see `customs_done`.
        self.customs_bays[offset + bay] = f64::INFINITY;
        let to = self.area(tractor, turn);
        self.push_move(MoveKind::Customs, container, Place::Yard { slot }, to, keys);
        self.busy_tractors[tractor] = true;
        let index = self.customs_jobs.len();
        self.customs_jobs.push(CustomsJob {
            container,
            tractor,
            bay: offset + bay,
            turn,
        });
        self.schedule(done + 60.0, Source::CustomsDone { index });
    }

    fn area(&self, tractor: usize, turn: f64) -> Place {
        let last = self.tractor_last(tractor);
        Place::Area {
            at: Point {
                y: LOAD_HEIGHT,
                ..last.at
            },
            heading: last.heading + turn,
        }
    }

    /// Back to the yard after the check.
    pub(super) fn customs_done(&mut self, index: usize, now: f64) {
        let CustomsJob {
            container,
            tractor,
            bay,
            turn,
        } = self.customs_jobs[index];
        let from = self.area(tractor, turn);
        let mut keys = Vec::new();
        let place = self.bring_to_yard(container, tractor, &mut keys, None, (now, now));
        self.customs_bays[bay] = keys[0].t + 30.0;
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
        let loaded = keys[keys.len() - 1].t + LOCK;
        let ride = self.tractor_to(tractor, WAREHOUSE_DOORS[door], WAREHOUSE_DOCK, loaded);
        let turn = half_turns(&ride);
        keys.extend(as_load(&ride, turn));
        let to = self.area(tractor, turn);
        self.push_move(
            MoveKind::Warehouse,
            container,
            Place::Yard { slot },
            to,
            keys,
        );
        let start = self.tractor_last(tractor).t + 180.0;
        let (goods, port) = (self.records[container].goods, self.records[container].port);
        let mut rng = self.numbers(Topic::Unpacking, container);
        let empty = self
            .day
            .warehouse
            .unpack(container, door, start, goods, port, &mut rng);
        self.records[container].mark(Stage::Unpacked, empty);
        self.busy_tractors[tractor] = true;
        let index = self.customs_jobs.len();
        self.customs_jobs.push(CustomsJob {
            container,
            tractor,
            bay: door,
            turn,
        });
        self.schedule(empty + 120.0, Source::Unpacked { index, door });
    }

    /// The empty container goes to the depot.
    pub(super) fn unpacked(&mut self, index: usize, door: usize, now: f64) {
        let CustomsJob {
            container,
            tractor,
            turn,
            ..
        } = self.customs_jobs[index];
        let from = self.area(tractor, turn);
        let mut keys = Vec::new();
        let depot = self.depot();
        let place = self.bring_to_yard(container, tractor, &mut keys, depot, (now, now));
        let left = keys[0].t;
        self.busy_tractors[tractor] = false;
        self.records[container].mark(Stage::Depot, keys[keys.len() - 1].t);
        self.push_move(MoveKind::Warehouse, container, from, place, keys);
        let pause = self.numbers(Topic::DoorPause, container).seconds(300, 1500);
        self.schedule(left + pause, Source::Door { door });
    }

    // --- Railway --------------------------------------------------------------------------

    pub(super) fn train(&mut self, track: usize, now: f64) {
        let index = self.day.trains.len();
        let first = index < EARLY_TRAINS;
        let arrives = if first { -600.0 } else { now };
        let z = TRACKS[track];
        let key = |t, x| Key {
            t,
            at: Point { x, y: 0.0, z },
            heading: ALONG,
        };
        let halt = arrives + (TRAIN - TRAIN_WAY) / TRAIN_SPEED;
        self.day.trains.push(super::Train {
            number: format!("KW {}", 4101 + index * 2),
            arrives,
            halts: halt,
            departs: None,
            keys: vec![key(arrives, TRAIN_WAY), key(halt, TRAIN)],
        });
        let visit = self.train_visits[track] * TRACKS.len() as u64 + track as u64;
        self.train_visits[track] += 1;
        let mut rng = Rng::stream(self.seed, Topic::TrainCargo, visit);
        let mut jobs = [const { Vec::new() }; RAIL_CRANES];
        for wagon in 0..WAGONS {
            // The wagons between two cranes stay as they are, so the cranes keep their distance.
            if wagon.is_multiple_of(WAGONS / RAIL_CRANES) {
                continue;
            }
            if rng.percent(38) {
                let at = wagon_cell(wagon);
                let from = Place::Train { train: index, at };
                let serial = TRAIN_SERIALS + visit as u32 * WAGONS as u32 + wagon as u32;
                let container = self.arrival(&mut rng, serial, Departure::Ship, Origin::Rail, from);
                self.records[container].mark(Stage::RailIn, halt);
                self.records[container].mark(Stage::Weighed, halt + 120.0);
                self.records[container].mark(Stage::Checked, halt + 120.0);
                jobs[wagon * RAIL_CRANES / WAGONS].push(RailJob::Unload(container, wagon));
            }
            // The same wagon can take another container afterwards.
            if rng.percent(55) {
                jobs[wagon * RAIL_CRANES / WAGONS].push(RailJob::Load(wagon));
            }
        }
        for list in &mut jobs {
            list.sort_by_key(|job| matches!(job, RailJob::Unload(..)));
        }
        self.rail_jobs.push(jobs);
        for side in 0..RAIL_CRANES {
            self.schedule(halt + 90.0, Source::Rail { train: index, side });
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
                let lane = rail_lane(from.x);
                let tractor = self.nearest_tractor(lane.x, now);
                self.tractor_to_rail(tractor, lane.x, now);
                let stand = self.tractor_last(tractor);
                let ready = stand.t;
                let pick = self.rail_cranes[side].reach(from, (ready - 45.0).max(now));
                self.rail_cranes[side].approach(from, pick);
                let mut keys = self.rail_cranes[side].carry(lane, stand.heading, ready);
                let free = self.rail_cranes[side].free();
                let place = self.bring_to_yard(container, tractor, &mut keys, None, (now, free));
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
                        let lane = rail_lane(target.x);
                        let (tractor, mut keys) = self.fetch_from_yard(container, slot, now);
                        let loaded = keys[keys.len() - 1].t + LOCK;
                        let turn = half_turns(&[self.tractor_last(tractor)]);
                        let ride = self.tractor_to_rail(tractor, lane.x, loaded);
                        keys.extend(as_load(&ride, turn));
                        let arrival = self.tractor_last(tractor).t;
                        let pick = self.rail_cranes[side].reach(lane, arrival);
                        self.rail_cranes[side].approach(lane, pick);
                        let path = self.rail_cranes[side].carry(target, ALONG, 0.0);
                        self.park_tractor(tractor, path[1].t);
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
            t: departs + (TRAIN - TRAIN_WAY) / TRAIN_SPEED,
            at: Point {
                x: TRAIN_WAY,
                ..halt.at
            },
            ..halt
        });
        for container in std::mem::take(&mut self.train_loads[train]) {
            self.records[container].mark(Stage::TrainLeft, departs);
        }
        let track = (0..TRACKS.len())
            .find(|&i| (TRACKS[i] - halt.at.z).abs() < 0.1)
            .unwrap_or(0);
        let visit = self.train_visits[track] * TRACKS.len() as u64 + track as u64;
        let pause = Rng::stream(self.seed, Topic::TrainPause, visit).seconds(1800, 5400);
        self.schedule(departs + pause, Source::Train { track });
    }

    pub(super) fn new_rail_cranes() -> Vec<Crane> {
        (0..RAIL_CRANES)
            .map(|side| {
                let wagon = side * WAGONS / RAIL_CRANES + WAGONS / RAIL_CRANES / 2;
                let at = Point {
                    x: TRAIN + wagon_cell(wagon).x,
                    y: RAIL_CRANE_HEIGHT,
                    z: RAIL_LANE,
                };
                Crane::new(at, RAIL_CRANE_HEIGHT, true, 2.0, 1.6)
            })
            .collect()
    }

    // --- Papers ---------------------------------------------------------------------------

    /// The shipping line releases a container some time after customs.
    fn release(&mut self, container: usize, cleared: f64) {
        let t = cleared + self.numbers(Topic::Release, container).seconds(300, 5400);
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
        let mut rng = self.numbers(Topic::Papers, container);
        match self.records[container].trade {
            Trade::Import => {
                let declared = stored + rng.seconds(300, 3600);
                let assessed = declared + rng.seconds(120, 900);
                self.records[container].mark(Stage::Declared, declared);
                self.records[container].mark(Stage::Assessed, assessed);
                let check = match rng.range(1, 100) {
                    1..=12 => Check::Xray,
                    13..=17 => Check::Inspection,
                    _ => Check::None,
                };
                self.records[container].check = check;
                if check == Check::None {
                    let cleared = assessed + rng.seconds(600, 7200);
                    self.records[container].mark(Stage::Cleared, cleared);
                    self.release(container, cleared);
                } else {
                    let start = assessed + rng.seconds(600, 7200);
                    self.schedule(start, Source::Customs { container });
                }
                match self.records[container].departure {
                    Departure::Rail => self.rail_exits.push(container),
                    Departure::Warehouse => self.unpack.push(container),
                    _ => {}
                }
            }
            Trade::Export => {
                let t = stored + rng.seconds(300, 5400);
                self.records[container].mark(Stage::ExportCleared, t);
            }
            Trade::Transshipment => {
                let t = stored + rng.seconds(60, 1200);
                self.records[container].mark(Stage::Transit, t);
            }
            Trade::Empty | Trade::Through => {}
        }
    }

    /// Invents the past of a container that is in the yard when the day starts.
    pub(super) fn past(&mut self, index: usize, container: &Container) {
        let stored = -match container.pickup {
            Some(waiting) => f64::from(waiting.hours) * HOUR,
            None => self.rng.seconds(9 * 3600, 80 * 3600),
        };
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
                let declared = stored + self.rng.seconds(600, 7200);
                let assessed = declared + self.rng.seconds(120, 1800);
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
                    let t = self.rng.seconds(60, latest as u32);
                    self.schedule(t, Source::Customs { container: index });
                } else {
                    let cleared = if enough_time && self.rng.percent(12) {
                        self.rng
                            .seconds(300, ((leaves - 5.0 * HOUR) as u32).min(100_000))
                    } else {
                        assessed + self.rng.seconds(600, 7200)
                    };
                    self.records[index].mark(Stage::Cleared, cleared);
                    self.release(index, cleared);
                }
            }
            Trade::Export => {
                let t = stored + self.rng.seconds(600, 7200);
                self.records[index].mark(Stage::ExportCleared, t);
            }
            Trade::Transshipment => {
                let t = stored + self.rng.seconds(60, 1800);
                self.records[index].mark(Stage::Transit, t);
            }
            Trade::Empty | Trade::Through => {}
        }
        // Announced abroad, weeks before a deep-sea ship arrives. Exports a few days before.
        let days = f64::from(self.rng.range(12, 34));
        self.records[index].mark(Stage::Announced, stored - days * 24.0 * HOUR);
        let filed = stored - self.rng.seconds(5 * 3600, 60 * 3600);
        self.records[index].mark(Stage::ExportFiled, filed);
    }
}

/// Place of a container on a tractor below the railway cranes.
fn rail_lane(x: f64) -> Point {
    Point {
        x,
        y: LOAD_HEIGHT,
        z: RAIL_LANE,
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
