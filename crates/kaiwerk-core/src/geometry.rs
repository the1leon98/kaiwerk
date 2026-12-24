//! Where things are in the terminal, in metres.
//!
//! `x` runs along the quay, `y` up and `z` from the quay to the gate. Looking from the water
//! to the yard, positive `x` is on the left, so block A and row 1 are on the left.

use serde::Serialize;

use crate::container::ContainerSize;
use crate::layout::{BlockKind, Slot, TerminalLayout};

pub const BAY: f64 = 6.5;
pub const ROW: f64 = 2.8;
pub const TIER: f64 = 2.64;
/// Space between two blocks for crane rails.
const BLOCK_GAP: f64 = 13.0;
/// First bay of every block.
pub const YARD_START: f64 = 85.0;
/// Transport vehicles stop here, behind the legs of the quay cranes.
pub const QUAY_LANE: f64 = 34.0;
/// Two lanes along the quay, one for each direction.
pub const DRIVE_LANES: [f64; 2] = [41.5, 46.5];
/// Transport vehicles hand over to the block crane here.
pub const WATERSIDE: f64 = 73.0;
/// Vehicles stand side by side in these lanes at both ends of a block.
pub const TRANSFER_LANES: [f64; 3] = [0.0, -7.0, 7.0];
/// Height of a container on a vehicle.
pub const LOAD_HEIGHT: f64 = 1.4;
/// The quay reaches from `-QUAY_HALF` to `QUAY_HALF`.
pub const QUAY_HALF: f64 = 620.0;
/// Trucks and trains leave the picture at this distance.
pub const FAR: f64 = 1100.0;
/// Trucks stop here at the gate.
pub const GATE: f64 = -560.0;
/// Distance of the gate lanes from the centre of the road.
pub const LANES_IN: [f64; 3] = [3.5, 9.5, 15.5];
pub const LANES_OUT: [f64; 2] = [-3.5, -9.5];
/// Entrance and exit of the X-ray tunnel. Trucks drive through it slowly.
pub const SCANNER: [f64; 2] = [330.0, 376.0];
pub const SCANNER_LANE: f64 = 262.0;
/// Containers wait here for the result of the X-ray picture.
pub const RESULT_BAYS: [f64; 4] = [384.0, 392.0, 400.0, 408.0];
pub const RESULT_Z: f64 = 238.0;
/// Doors of the hall in which customs opens containers.
pub const INSPECTION_DOORS: [f64; 4] = [424.0, 433.0, 442.0, 451.0];
pub const INSPECTION_Z: f64 = 222.0;
/// Doors of the warehouse.
pub const WAREHOUSE_DOORS: [f64; 8] = [500.0, 512.0, 524.0, 536.0, 548.0, 560.0, 572.0, 584.0];
pub const WAREHOUSE_DOCK: f64 = 282.0;
/// Walls of the warehouse along `x` and `z`.
pub const WAREHOUSE: [f64; 4] = [488.0, 602.0, 172.0, 274.5];
/// Railway behind the road, counted from the road.
pub const RAIL_LANE: f64 = 24.0;
pub const TRACKS: [f64; 3] = [33.0, 38.5, 44.0];
/// Middle of a train at the platform, distance of its wagons and height of a wagon.
pub const TRAIN: f64 = 60.0;
pub const WAGON: f64 = 14.4;
pub const WAGON_HEIGHT: f64 = 1.2;

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct Point {
    pub x: f64,
    pub y: f64,
    pub z: f64,
}

/// Sizes the user interface needs to draw the terminal.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Geometry {
    pub bay: f64,
    pub row: f64,
    pub tier: f64,
    pub yard_start: f64,
    pub yard_end: f64,
    pub width: f64,
    pub block_centers: Vec<f64>,
    pub waterside: f64,
    pub landside: f64,
    pub road: f64,
    pub quay_half: f64,
    /// Places in front of the yard where transport vehicles wait for work.
    pub parking: Vec<f64>,
    /// Trucks turn around between two blocks, next to the road.
    pub turning_bays: Vec<f64>,
    /// Parking places of the tractors, as x and z.
    pub depot: Vec<[f64; 2]>,
    pub gate: f64,
    pub lanes_in: [f64; 3],
    pub lanes_out: [f64; 2],
    pub scanner: [f64; 2],
    pub scanner_lane: f64,
    pub result_bays: [f64; 4],
    pub result_z: f64,
    pub inspection_doors: [f64; 4],
    pub inspection_z: f64,
    pub warehouse: [f64; 4],
    pub warehouse_doors: [f64; 8],
    pub warehouse_dock: f64,
    pub rail_lane: f64,
    pub tracks: [f64; 3],
    pub train: f64,
    pub wagon: f64,
}

impl Geometry {
    pub fn new(layout: &TerminalLayout) -> Self {
        let widths: Vec<f64> = layout
            .blocks
            .iter()
            .map(|block| f64::from(block.rows) * ROW + BLOCK_GAP)
            .collect();
        // The yard is in the middle, the depot follows on its right side.
        let is_storage = |index: usize| layout.blocks[index].kind == BlockKind::Storage;
        let width: f64 = (0..widths.len())
            .filter(|&i| is_storage(i))
            .map(|i| widths[i])
            .sum();
        let mut before = 0.0;
        let block_centers: Vec<f64> = widths
            .iter()
            .enumerate()
            .map(|(index, own)| {
                let gap = if is_storage(index) { 0.0 } else { BLOCK_GAP };
                let center = width / 2.0 - before - gap - own / 2.0;
                before += own + gap;
                center
            })
            .collect();
        let bays = layout.blocks.iter().map(|b| b.bays).max().unwrap_or(0);
        let yard_end = YARD_START + f64::from(bays) * BAY;
        let road = yard_end + 44.0;
        let landside = yard_end + 12.0;
        let mut turning_bays: Vec<f64> = block_centers
            .windows(2)
            .map(|pair| f64::midpoint(pair[0], pair[1]))
            .collect();
        turning_bays.sort_by(f64::total_cmp);
        let edge = width / 2.0 + 22.0;
        let row = |from: f64, count: u32| (0..count).map(move |i| from + f64::from(i) * 6.0);
        // Between the blocks and on both sides of the yard, with space for the workshop.
        let parking = turning_bays
            .iter()
            .copied()
            .chain(row(edge, 14))
            .chain(row(-edge - 72.0, 4))
            .chain(row(-edge - 210.0, 12))
            .collect();
        Self {
            bay: BAY,
            row: ROW,
            tier: TIER,
            yard_start: YARD_START,
            yard_end,
            width,
            block_centers,
            waterside: WATERSIDE,
            landside,
            road,
            quay_half: QUAY_HALF,
            parking,
            turning_bays,
            depot: (0..26)
                .map(|i| [GATE + 60.0 + f64::from(i) * 5.0, landside - 20.0])
                .collect(),
            gate: GATE,
            lanes_in: LANES_IN,
            lanes_out: LANES_OUT,
            scanner: SCANNER,
            scanner_lane: SCANNER_LANE,
            result_bays: RESULT_BAYS,
            result_z: RESULT_Z,
            inspection_doors: INSPECTION_DOORS,
            inspection_z: INSPECTION_Z,
            warehouse: WAREHOUSE,
            warehouse_doors: WAREHOUSE_DOORS,
            warehouse_dock: WAREHOUSE_DOCK,
            rail_lane: road + RAIL_LANE,
            tracks: TRACKS.map(|z| road + z),
            train: TRAIN,
            wagon: WAGON,
        }
    }

    /// Bottom centre of a container in the yard.
    pub fn slot(&self, layout: &TerminalLayout, slot: Slot, size: ContainerSize) -> Point {
        let block = usize::from(slot.block);
        let rows = f64::from(layout.blocks[block].rows);
        Point {
            x: self.block_centers[block] - (f64::from(slot.row) - (rows - 1.0) / 2.0) * ROW,
            y: f64::from(slot.tier) * TIER,
            z: YARD_START + (f64::from(slot.bay) + f64::from(size.bays()) / 2.0) * BAY,
        }
    }
}
