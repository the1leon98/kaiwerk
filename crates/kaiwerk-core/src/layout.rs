//! Geometry-free description of the terminal: blocks and storage positions.

use serde::Serialize;

/// A storage position. All indexes start at zero.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize)]
pub struct Slot {
    pub block: u16,
    /// Position along the block, counted from the quay to the gate.
    pub bay: u16,
    /// Position across the block.
    pub row: u16,
    /// Height, zero is the ground.
    pub tier: u16,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum BlockKind {
    Storage,
    /// Empty containers are checked and kept here until they are needed again.
    Depot,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Block {
    pub name: String,
    pub kind: BlockKind,
    pub bays: u16,
    pub rows: u16,
    pub tiers: u16,
    /// The last `reefer_bays` bays have power connections.
    pub reefer_bays: u16,
}

impl Block {
    /// Capacity in TEU, the unit for one 20-foot container.
    pub fn capacity_teu(&self) -> u32 {
        u32::from(self.bays) * u32::from(self.rows) * u32::from(self.tiers)
    }

    pub fn has_power(&self, bay: u16) -> bool {
        bay < self.bays && bay >= self.bays.saturating_sub(self.reefer_bays)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalLayout {
    pub name: String,
    /// Blocks stand side by side at a right angle to the quay.
    pub blocks: Vec<Block>,
    pub quay_cranes: u16,
}

impl TerminalLayout {
    pub fn capacity_teu(&self) -> u32 {
        self.blocks.iter().map(Block::capacity_teu).sum()
    }
}
