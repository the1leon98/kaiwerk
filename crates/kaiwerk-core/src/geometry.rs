//! Where things are in the terminal, in metres.
//!
//! `x` runs along the quay, `y` up and `z` from the quay to the gate. Looking from the water
//! to the yard, positive `x` is on the left, so block A and row 1 are on the left.

use serde::Serialize;

use crate::container::ContainerSize;
use crate::layout::{Slot, TerminalLayout};

pub const BAY: f64 = 6.5;
pub const ROW: f64 = 2.8;
pub const TIER: f64 = 2.64;
/// Space between two blocks for crane rails.
const BLOCK_GAP: f64 = 13.0;
/// First bay of every block.
pub const YARD_START: f64 = 72.0;
/// Transport vehicles stop here under a quay crane.
pub const QUAY_LANE: f64 = 17.0;
/// Two lanes along the quay, one for each direction.
pub const DRIVE_LANES: [f64; 2] = [35.0, 40.0];
/// Transport vehicles hand over to the block crane here.
pub const WATERSIDE: f64 = 60.0;
/// Centre line of a ship at the quay.
pub const BERTH: f64 = -19.0;
/// Vehicles stand side by side in these lanes at both ends of a block.
pub const TRANSFER_LANES: [f64; 3] = [0.0, -7.0, 7.0];
/// Height of a container on a vehicle.
pub const LOAD_HEIGHT: f64 = 1.4;
/// Height of the ship deck above the quay.
pub const DECK: f64 = 3.0;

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
    pub deck: f64,
}

impl Geometry {
    pub fn new(layout: &TerminalLayout) -> Self {
        let widths: Vec<f64> = layout
            .blocks
            .iter()
            .map(|block| f64::from(block.rows) * ROW + BLOCK_GAP)
            .collect();
        let width: f64 = widths.iter().sum();
        let mut before = 0.0;
        let block_centers = widths
            .iter()
            .map(|own| {
                let center = width / 2.0 - before - own / 2.0;
                before += own;
                center
            })
            .collect();
        let bays = layout.blocks.iter().map(|b| b.bays).max().unwrap_or(0);
        let yard_end = YARD_START + f64::from(bays) * BAY;
        Self {
            bay: BAY,
            row: ROW,
            tier: TIER,
            yard_start: YARD_START,
            yard_end,
            width,
            block_centers,
            waterside: WATERSIDE,
            landside: yard_end + 12.0,
            road: yard_end + 36.0,
            deck: DECK,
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

    /// Centre of a berth along the quay.
    pub fn berth(&self, index: usize, berths: usize) -> f64 {
        self.width * (0.5 - (index as f64 + 0.5) / berths as f64)
    }
}
