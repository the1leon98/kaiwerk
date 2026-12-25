//! Receivers of import containers and when their trucks come.
//!
//! This is the invented world outside the terminal. The terminal sees the papers of a container
//! and, afterwards, how long it stood in the yard. It does not see the rules in this file. The
//! model in `forecast.rs` has to find them in past pickups.

use crate::container::ContainerSize;
use crate::journey::{GOODS, PORTS};
use crate::rng::Rng;

pub const RECEIVERS: u32 = 48;
/// Kinds of refrigerated goods.
pub const FRESH: u32 = 4;
/// All kinds of goods for the forecast, the refrigerated ones last.
pub const CATEGORIES: u32 = GOODS + FRESH;

/// Customs, release and the order for a truck take a day, nobody comes earlier.
const FIRST: f64 = 24.0;
/// Usual hours in the yard per kind of goods. They are chosen so that trucks fetch about as many
/// containers in a day as ships bring for them. Otherwise the yard would run empty.
const USUAL: [f64; CATEGORIES as usize] = [
    160.0, 76.0, 102.0, 130.0, 140.0, 64.0, 174.0, 150.0, 188.0, 122.0, 128.0, 114.0, // dry
    50.0, 66.0, 56.0, 48.0, // refrigerated
];
const HABITS: u64 = 0x4A1D_0C4B_0000_0000;
/// Other random numbers than those of any simulated day.
const HISTORY: u64 = 0x4157_0217;

/// What the papers of an import container say before a truck picks it up.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Consignment {
    pub receiver: u32,
    pub goods: u32,
    pub port: u32,
    pub refrigerated: bool,
    pub size: ContainerSize,
}

impl Consignment {
    pub fn category(&self) -> usize {
        let index = if self.refrigerated {
            GOODS + self.goods % FRESH
        } else {
            self.goods
        };
        index as usize
    }
}

/// An import container of the yard that a truck will fetch.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Waiting {
    pub consignment: Consignment,
    /// Hours since it was put into the yard.
    pub hours: u16,
}

/// A finished pickup.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Past {
    pub consignment: Consignment,
    /// Hours between storage and pickup.
    pub hours: f64,
}

struct Receiver {
    /// Large receivers get more containers.
    share: u32,
    goods: [u32; 3],
    /// Some fetch at once, others use the terminal as a store.
    pace: f64,
    /// These goods are needed urgently.
    urgent: u32,
}

fn receiver(index: u32) -> Receiver {
    let mut rng = Rng::new(HABITS + u64::from(index));
    let size = rng.range(1, 10);
    let goods = [(); 3].map(|()| rng.range(0, GOODS - 1));
    Receiver {
        share: size * size + 4,
        goods,
        pace: 0.5 + f64::from(rng.range(0, 120)) / 100.0,
        urgent: goods[0],
    }
}

/// Invents the papers of an import container.
pub fn consignment(rng: &mut Rng, size: ContainerSize, refrigerated: bool) -> Consignment {
    let total: u32 = (0..RECEIVERS).map(|index| receiver(index).share).sum();
    let mut left = rng.range(1, total);
    let mut index = 0;
    while left > receiver(index).share {
        left -= receiver(index).share;
        index += 1;
    }
    let usual = receiver(index).goods[rng.range(0, 2) as usize];
    let goods = if rng.percent(85) {
        usual
    } else {
        rng.range(0, GOODS - 1)
    };
    Consignment {
        receiver: index,
        goods,
        port: rng.range(0, PORTS - 1),
        refrigerated,
        size,
    }
}

/// Decides after how many hours in the yard the truck comes.
pub fn hours_until_pickup(rng: &mut Rng, consignment: &Consignment) -> f64 {
    let receiver = receiver(consignment.receiver);
    let mut usual = USUAL[consignment.category()] * receiver.pace;
    if consignment.goods == receiver.urgent {
        usual *= 0.7;
    }
    // Papers take longer for some ports.
    usual *= 0.92 + 0.02 * f64::from(consignment.port);
    let dice = (0..3).map(|_| f64::from(rng.range(0, 1000))).sum::<f64>() / 3000.0;
    let mut luck = 0.1 + 1.8 * dice;
    // Missing papers, no truck, or a full warehouse at the receiver.
    if rng.percent(8) {
        luck *= 1.9;
    }
    FIRST + (usual - FIRST).max(6.0) * luck
}

/// An import container that has not been fetched yet, and the hours until that happens.
pub fn waiting(rng: &mut Rng, size: ContainerSize, refrigerated: bool) -> (Waiting, u16) {
    loop {
        let consignment = consignment(rng, size, refrigerated);
        let total = hours_until_pickup(rng, &consignment);
        let hours = rng.range(9, 400) as u16;
        // Everything that came at that time and was already fetched is not in the yard.
        let left = total - f64::from(hours);
        if left > 1.0 {
            return (Waiting { consignment, hours }, left as u16);
        }
    }
}

/// Past pickups in the order in which they happened.
pub fn history(count: usize) -> Vec<Past> {
    let mut rng = Rng::new(HISTORY);
    (0..count)
        .map(|_| {
            let size = if rng.percent(70) {
                ContainerSize::Forty
            } else {
                ContainerSize::Twenty
            };
            let refrigerated = rng.percent(8);
            let consignment = consignment(&mut rng, size, refrigerated);
            let hours = hours_until_pickup(&mut rng, &consignment);
            Past { consignment, hours }
        })
        .collect()
}
