//! The ships of the simulation. Their sizes follow real ship types that call at Hamburg, see
//! the sources in the README. Names and voyages are invented.

use serde::Serialize;

use crate::geometry::{Point, TIER};

/// Distance between two rows of containers on deck.
const ROW: f64 = 2.52;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ShipType {
    /// About 400 m, more than 23,000 TEU, with bridge and funnel on two separate islands.
    Megamax,
    /// About 335 m, 8,750 TEU, with one deckhouse behind the middle.
    Panamax,
    /// About 169 m for the Baltic Sea, with the deckhouse at the stern.
    Feeder,
}

/// Sizes in metres. Positions along the ship count from its middle to the bow.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShipClass {
    pub kind: ShipType,
    pub length: f64,
    pub beam: f64,
    /// Height of the hatch covers above the quay.
    pub deck: f64,
    /// Centre of every container bay.
    pub bays: Vec<f64>,
    pub rows: usize,
    pub tiers: usize,
    /// Bays that every quay crane works on. Two free bays keep the cranes apart.
    #[serde(skip)]
    pub crane_bays: Vec<std::ops::Range<usize>>,
    /// Containers loaded at most during one call.
    #[serde(skip)]
    pub exports: u32,
}

fn bays(first: f64, count: usize, pitch: f64) -> impl Iterator<Item = f64> {
    (0..count).map(move |i| first - i as f64 * pitch)
}

impl ShipType {
    pub fn class(self) -> ShipClass {
        match self {
            Self::Megamax => ShipClass {
                kind: self,
                length: 400.0,
                beam: 61.0,
                deck: 8.0,
                bays: bays(170.5, 6, 14.5)
                    .chain(bays(66.5, 11, 14.5))
                    .chain(bays(-120.0, 5, 14.5))
                    .collect(),
                rows: 23,
                tiers: 7,
                crane_bays: vec![0..4, 6..10, 12..16, 17..21],
                exports: 130,
            },
            Self::Panamax => ShipClass {
                kind: self,
                length: 335.0,
                beam: 42.8,
                deck: 5.5,
                bays: bays(133.0, 13, 14.2).chain(bays(-77.0, 6, 14.2)).collect(),
                rows: 16,
                tiers: 6,
                crane_bays: vec![0..5, 7..12, 13..18],
                exports: 90,
            },
            Self::Feeder => ShipClass {
                kind: self,
                length: 169.0,
                beam: 27.2,
                deck: 3.0,
                bays: bays(58.0, 8, 13.8).collect(),
                rows: 10,
                tiers: 4,
                crane_bays: vec![0..3, 5..8],
                exports: 34,
            },
        }
    }

    pub const fn names(self) -> &'static [&'static str] {
        match self {
            Self::Megamax => &["KW Hansestadt", "KW Elbe"],
            Self::Panamax => &["KW Alster", "KW Speicherstadt", "KW Michel"],
            Self::Feeder => &["KW Bille", "KW Este", "KW Oste", "KW Stör", "KW Wümme"],
        }
    }
}

impl ShipClass {
    /// Distance of the centre line from the quay edge.
    pub fn berth_z(&self) -> f64 {
        -(self.beam / 2.0 + 3.0)
    }

    /// Bottom centre of a container, relative to the middle of the ship.
    pub fn cell(&self, bay: usize, row: usize, tier: usize) -> Point {
        Point {
            x: self.bays[bay],
            y: self.deck + tier as f64 * TIER,
            z: (row as f64 - (self.rows as f64 - 1.0) / 2.0) * ROW,
        }
    }
}

/// A place at the quay that is as long as its ships.
#[derive(Debug, Clone, Copy)]
pub struct Berth {
    pub x: f64,
    pub ships: ShipType,
    /// Arrival of the first ship in seconds. Ships with a negative time are already there.
    pub first: f64,
}

impl Berth {
    pub fn class(&self) -> ShipClass {
        self.ships.class()
    }
}

/// From left to right, seen from the water. There are at least 30 m between two ships.
pub const BERTHS: [Berth; 4] = [
    Berth {
        x: 385.0,
        ships: ShipType::Megamax,
        first: -7200.0,
    },
    Berth {
        x: -15.0,
        ships: ShipType::Panamax,
        first: 20.0,
    },
    Berth {
        x: -299.0,
        ships: ShipType::Feeder,
        first: -4800.0,
    },
    Berth {
        x: -501.0,
        ships: ShipType::Feeder,
        first: 4500.0,
    },
];

/// First quay crane of a berth.
pub fn first_crane(berth: usize) -> usize {
    BERTHS[..berth]
        .iter()
        .map(|b| b.class().crane_bays.len())
        .sum()
}
