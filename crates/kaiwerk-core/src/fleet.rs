//! The ships of the simulation. Their sizes follow real ship types that call at Hamburg, see
//! the sources in the README. Names and voyages are invented.

use serde::Serialize;

use crate::geometry::{Point, TIER};

/// Distance between two rows of containers on deck.
const ROW: f64 = 2.52;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ShipType {
    /// 400 m, 23,660 TEU, bridge and funnel on two separate islands. Like "Manila Express".
    Megamax,
    /// 350 m, 16,000 TEU, bridge at the bow and funnel at the stern. Like "Ane Maersk".
    Forward,
    /// 300 m but 48 m wide, 9,000 TEU, one deckhouse behind the middle. Like "San Clemente".
    Widebeam,
    /// 223 m, 3,100 TEU, as wide as the old locks of Panama. Like "Maersk Bali".
    Regional,
    /// 151 m, 1,036 TEU, deckhouse at the stern, fits the Kiel Canal. Like "WES Janine".
    Feeder,
}

pub const SHIP_TYPES: [ShipType; 5] = [
    ShipType::Megamax,
    ShipType::Forward,
    ShipType::Widebeam,
    ShipType::Regional,
    ShipType::Feeder,
];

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
    /// Rows side by side and layers of every bay. The hull is narrow at the bow, and the
    /// crew has to see over the containers in front of the bridge.
    pub rows: Vec<usize>,
    pub tiers: Vec<usize>,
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

/// Own values for the first and the last bays, and `full` for all others.
fn taper(count: usize, front: &[usize], full: usize, back: &[usize]) -> Vec<usize> {
    let middle = count - front.len() - back.len();
    let mut values = front.to_vec();
    values.extend(std::iter::repeat_n(full, middle));
    values.extend(back);
    values
}

impl ShipType {
    pub fn class(self) -> ShipClass {
        match self {
            Self::Megamax => ShipClass {
                kind: self,
                length: 400.0,
                beam: 61.0,
                deck: 8.0,
                bays: bays(163.0, 5, 14.5)
                    .chain(bays(66.5, 11, 14.5))
                    .chain(bays(-120.0, 5, 14.5))
                    .collect(),
                rows: taper(21, &[17, 21], 23, &[]),
                tiers: taper(21, &[4, 5, 6, 6], 7, &[6]),
                crane_bays: vec![0..4, 6..10, 12..15, 17..21],
                exports: 130,
            },
            Self::Forward => ShipClass {
                kind: self,
                length: 350.6,
                beam: 53.5,
                deck: 7.0,
                bays: bays(121.0, 18, 14.5).collect(),
                rows: vec![20; 18],
                tiers: taper(18, &[], 7, &[6, 5]),
                crane_bays: vec![0..5, 7..11, 13..18],
                exports: 110,
            },
            Self::Widebeam => ShipClass {
                kind: self,
                length: 300.0,
                beam: 48.2,
                deck: 6.0,
                bays: bays(112.0, 10, 14.3).chain(bays(-65.5, 5, 14.3)).collect(),
                rows: taper(15, &[14], 18, &[]),
                tiers: taper(15, &[3, 4, 5], 6, &[]),
                crane_bays: vec![0..4, 6..10, 11..15],
                exports: 80,
            },
            Self::Regional => ShipClass {
                kind: self,
                length: 223.5,
                beam: 32.26,
                deck: 4.0,
                bays: bays(78.0, 8, 14.0).chain(bays(-64.5, 3, 14.0)).collect(),
                rows: taper(11, &[10], 12, &[]),
                tiers: taper(11, &[3, 4], 5, &[4]),
                crane_bays: vec![0..3, 5..8],
                exports: 45,
            },
            Self::Feeder => ShipClass {
                kind: self,
                length: 151.7,
                beam: 23.4,
                deck: 2.6,
                bays: bays(49.0, 7, 13.8).collect(),
                rows: taper(7, &[7], 9, &[]),
                tiers: taper(7, &[3], 4, &[]),
                crane_bays: vec![0..3, 5..7],
                exports: 24,
            },
        }
    }

    pub const fn names(self) -> &'static [&'static str] {
        match self {
            Self::Megamax => &["KW Hansestadt", "KW Elbe"],
            Self::Forward => &["KW Speicherstadt", "KW Landungsbrücken"],
            Self::Widebeam => &["KW Alster", "KW Michel"],
            Self::Regional => &["KW Finkenwerder", "KW Övelgönne", "KW Blankenese"],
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
            z: (row as f64 - (self.rows[bay] as f64 - 1.0) / 2.0) * ROW,
        }
    }
}

/// A place at the quay. Its ship types take turns and need the same number of cranes.
#[derive(Debug, Clone, Copy)]
pub struct Berth {
    pub x: f64,
    pub ships: &'static [ShipType],
    /// Arrival of the first ship in seconds. Ships with a negative time are already there.
    pub first: f64,
}

impl Berth {
    /// Type of the first, second, ... ship.
    pub fn class(&self, visit: usize) -> ShipClass {
        self.ships[visit % self.ships.len()].class()
    }

    pub fn cranes(&self) -> usize {
        self.class(0).crane_bays.len()
    }
}

/// From left to right, seen from the water. There are at least 30 m between two ships.
pub const BERTHS: [Berth; 4] = [
    Berth {
        x: 402.0,
        ships: &[ShipType::Megamax],
        first: -7200.0,
    },
    Berth {
        x: -5.0,
        ships: &[ShipType::Forward, ShipType::Widebeam],
        first: 20.0,
    },
    Berth {
        x: -324.0,
        ships: &[ShipType::Regional],
        first: -4800.0,
    },
    Berth {
        x: -543.0,
        ships: &[ShipType::Feeder],
        first: 4500.0,
    },
];

/// First quay crane of a berth.
pub fn first_crane(berth: usize) -> usize {
    BERTHS[..berth].iter().map(Berth::cranes).sum()
}
