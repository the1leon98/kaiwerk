//! Where things are in the terminal, in metres.
//!
//! The arrangement follows the Container Terminal Altenwerder in Hamburg, see the sources in the
//! README. `x` runs along the quay to the south, `y` up and `z` from the quay to the land, which
//! is the west. Looking from the water to the yard, positive `x` is on the left, so block A and
//! row 1 are on the left.

use serde::Serialize;

use crate::container::ContainerSize;
use crate::layout::{Slot, TerminalLayout};

pub const BAY: f64 = 6.5;
pub const ROW: f64 = 2.8;
pub const TIER: f64 = 2.64;
/// First bay of every block.
pub const YARD_START: f64 = 144.5;
/// Rails of the quay cranes.
pub const QUAY_RAILS: [f64; 2] = [5.0, 40.0];
/// Transport vehicles stop here, behind the legs of the quay cranes.
pub const QUAY_LANE: f64 = 46.0;
/// Two lanes along the quay, one for each direction.
pub const DRIVE_LANES: [f64; 2] = [60.0, 65.0];
/// Transport vehicles wait here, side by side.
pub const PARKING: f64 = 92.0;
/// Transport vehicles hand over to the block crane here.
pub const WATERSIDE: f64 = 132.5;
/// Vehicles stand side by side in these lanes at both ends of a block.
pub const TRANSFER_LANES: [f64; 7] = [0.0, -8.0, 8.0, -4.0, 4.0, -12.0, 12.0];
/// Distance between the rails of a block crane, and where they start and end along `z`.
pub const CRANE_GAUGE: f64 = 40.1;
pub const CRANE_TRACK: [f64; 2] = [120.0, 425.0];
/// Height of a container on a vehicle.
pub const LOAD_HEIGHT: f64 = 1.4;
/// The quay reaches from `-QUAY_HALF` to `QUAY_HALF`.
pub const QUAY_HALF: f64 = 760.0;
/// Trains and ships leave the picture beyond this distance.
pub const FAR: f64 = 1100.0;
/// Middle of the blocks from south to north, taken from the map of Altenwerder.
///
/// Contains information from OpenStreetMap, available under the Open Database License, see
/// `apps/desktop/src/data/README.md`.
pub const BLOCK_CENTERS: [f64; 26] = [
    696.1, 654.0, 611.9, 570.2, 528.3, 486.2, 444.4, 402.4, 360.4, 318.4, 276.6, 234.2, 192.4,
    149.9, 108.5, 66.3, 2.1, -39.8, -81.9, -123.9, -166.1, -207.6, -249.6, -292.3, -335.1, -375.8,
];
/// The only gap between two blocks that is wide enough for a truck to turn around.
pub const TURNING_BAY: f64 = 34.2;
/// Middle of the road behind the blocks.
pub const ROAD: f64 = 446.5;
/// Distance of the two lanes from the middle of a road. Everybody keeps right.
pub const LANE: f64 = 3.5;
/// Trucks stop here at the gates, which are roofs across the lanes. Entrance, then exit.
pub const GATES: [f64; 2] = [383.0, 342.0];
/// Lanes below the two roofs along `x`.
pub const LANES_IN: [f64; 3] = [-459.0, -469.0, -479.0];
pub const LANES_OUT: [f64; 2] = [-417.0, -427.0];
/// Public road to the terminal, inbound and outbound.
pub const PUBLIC_ROAD: [f64; 2] = [245.0, 238.0];
/// It bends at the first `x` of a lane. Trucks appear and disappear at the second one.
pub const PUBLIC_WAY: [[f64; 2]; 2] = [[-690.8, -839.5], [-696.7, -846.6]];
pub const PUBLIC_END: f64 = 1060.0;
/// Trucks pass the pre-gate on this loop: down, around and up again.
pub const PREGATE_LOOP: [f64; 2] = [-560.0, -536.0];
pub const PREGATE: f64 = 655.0;
/// Way from the loop to the lanes of the entrance.
pub const FORECOURT: f64 = 285.0;
/// Entrance and exit of the X-ray tunnel. Trucks drive through it slowly.
pub const SCANNER: [f64; 2] = [-190.0, -236.0];
pub const SCANNER_LANE: f64 = 464.0;
/// Containers wait here for the result of the X-ray picture.
pub const RESULT_BAYS: [f64; 4] = [-250.0, -258.0, -266.0, -274.0];
pub const RESULT_Z: f64 = 486.0;
/// Doors of the hall in which customs opens containers.
pub const INSPECTION_DOORS: [f64; 4] = [-288.0, -297.0, -306.0, -315.0];
pub const INSPECTION_Z: f64 = 486.0;
/// Tractors wait here, facing the road.
const DEPOT: f64 = 483.0;
const DEPOT_PLACES: usize = 20;
/// Doors of the warehouse.
pub const WAREHOUSE_DOORS: [f64; 8] = [-96.0, -84.0, -72.0, -60.0, -48.0, -36.0, -24.0, -12.0];
pub const WAREHOUSE_DOCK: f64 = 730.0;
/// Walls of the warehouse along `x` and `z`. It is a part of the northern logistics hall.
pub const WAREHOUSE: [f64; 4] = [-108.0, 6.0, 620.0, 722.5];
/// Way to the warehouse around the closed end of the railway: two roads across at the end of the
/// tracks as `x`, one behind them as `z`, between the two halls and behind the hall.
pub const AROUND_RAIL: [f64; 2] = [607.5, 651.5];
pub const BEHIND_RAIL: f64 = 591.0;
pub const BETWEEN_HALLS: f64 = 27.0;
pub const BEHIND_HALL: f64 = 757.0;
/// Tractors stop here below the railway cranes, beside the tracks.
pub const RAIL_LANE: f64 = 502.0;
pub const TRACKS: [f64; 9] = [
    511.5, 515.8, 520.8, 525.5, 530.2, 535.0, 539.7, 544.0, 553.3,
];
/// Middle of a train at the platform, distance of its wagons and height of a wagon.
pub const TRAIN: f64 = 190.0;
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
    pub block_centers: Vec<f64>,
    pub waterside: f64,
    pub landside: f64,
    pub transfer_lanes: [f64; 7],
    pub crane_gauge: f64,
    pub crane_track: [f64; 2],
    pub road: f64,
    pub lane: f64,
    pub quay_half: f64,
    pub quay_rails: [f64; 2],
    pub quay_lane: f64,
    pub drive_lanes: [f64; 2],
    /// Places where transport vehicles wait for work.
    pub parking: Vec<f64>,
    pub parking_z: f64,
    pub turning_bay: f64,
    /// Parking places of the tractors, as x and z.
    pub depot: Vec<[f64; 2]>,
    pub gates: [f64; 2],
    pub lanes_in: [f64; 3],
    pub lanes_out: [f64; 2],
    pub public_road: [f64; 2],
    pub public_way: [[f64; 2]; 2],
    pub public_end: f64,
    pub pregate_loop: [f64; 2],
    pub pregate: f64,
    pub forecourt: f64,
    pub scanner: [f64; 2],
    pub scanner_lane: f64,
    pub result_bays: [f64; 4],
    pub result_z: f64,
    pub inspection_doors: [f64; 4],
    pub inspection_z: f64,
    pub warehouse: [f64; 4],
    pub warehouse_doors: [f64; 8],
    pub warehouse_dock: f64,
    pub around_rail: [f64; 2],
    pub behind_rail: f64,
    pub between_halls: f64,
    pub behind_hall: f64,
    pub rail_lane: f64,
    pub tracks: [f64; 9],
    pub train: f64,
    pub wagon: f64,
}

impl Geometry {
    /// Smaller layouts, as in the tests, use the first blocks of the terminal.
    pub fn new(layout: &TerminalLayout) -> Self {
        let block_centers = BLOCK_CENTERS[..layout.blocks.len()].to_vec();
        let bays = layout.blocks.iter().map(|b| b.bays).max().unwrap_or(0);
        let yard_end = YARD_START + f64::from(bays) * BAY;
        let row = |from: f64, count: u32| (0..count).map(move |i| from + f64::from(i) * 6.0);
        // Two between every pair of blocks, more in the wide gap and at both ends.
        let parking = BLOCK_CENTERS
            .windows(2)
            .map(|pair| f64::midpoint(pair[0], pair[1]))
            .flat_map(|x| [x + 3.0, x - 3.0])
            .chain([-15.0, -9.0, 9.0, 15.0].map(|x| TURNING_BAY + x))
            .chain(row(718.0, 4))
            .chain(row(-560.0, 25))
            .collect();
        Self {
            bay: BAY,
            row: ROW,
            tier: TIER,
            yard_start: YARD_START,
            yard_end,
            block_centers,
            waterside: WATERSIDE,
            landside: yard_end + 12.0,
            transfer_lanes: TRANSFER_LANES,
            crane_gauge: CRANE_GAUGE,
            crane_track: CRANE_TRACK,
            road: ROAD,
            lane: LANE,
            quay_half: QUAY_HALF,
            quay_rails: QUAY_RAILS,
            quay_lane: QUAY_LANE,
            drive_lanes: DRIVE_LANES,
            parking,
            parking_z: PARKING,
            turning_bay: TURNING_BAY,
            depot: (0..DEPOT_PLACES)
                .map(|i| [-345.0 - i as f64 * 5.0, DEPOT])
                .collect(),
            gates: GATES,
            lanes_in: LANES_IN,
            lanes_out: LANES_OUT,
            public_road: PUBLIC_ROAD,
            public_way: PUBLIC_WAY,
            public_end: PUBLIC_END,
            pregate_loop: PREGATE_LOOP,
            pregate: PREGATE,
            forecourt: FORECOURT,
            scanner: SCANNER,
            scanner_lane: SCANNER_LANE,
            result_bays: RESULT_BAYS,
            result_z: RESULT_Z,
            inspection_doors: INSPECTION_DOORS,
            inspection_z: INSPECTION_Z,
            warehouse: WAREHOUSE,
            warehouse_doors: WAREHOUSE_DOORS,
            warehouse_dock: WAREHOUSE_DOCK,
            around_rail: AROUND_RAIL,
            behind_rail: BEHIND_RAIL,
            between_halls: BETWEEN_HALLS,
            behind_hall: BEHIND_HALL,
            rail_lane: RAIL_LANE,
            tracks: TRACKS,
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
