//! Small deterministic random number generator (SplitMix64).
//!
//! Demo data must be identical on every machine, so the algorithm is fixed here.
//! It is not suitable for anything related to security.

#[derive(Debug, Clone)]
pub struct Rng(u64);

/// What random numbers are used for.
#[derive(Debug, Clone, Copy)]
pub enum Topic {
    ShipCargo = 1,
    ShipPause,
    TrainCargo,
    TrainPause,
    Papers,
    Release,
    Customs,
    Unpacking,
    DoorPause,
}

impl Rng {
    pub fn new(seed: u64) -> Self {
        Self(seed)
    }

    /// Own numbers for one topic and one thing, for example the cargo of a ship. They stay the
    /// same if other things happen earlier or later, so two days with different plans can be
    /// compared.
    pub fn stream(seed: u64, topic: Topic, thing: u64) -> Self {
        let mut mixed =
            Self(seed ^ (topic as u64) << 56 ^ thing.wrapping_mul(0xD6E8_FEB8_6659_FD93));
        Self(mixed.next())
    }

    pub fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    /// Number in `low..=high`.
    pub fn range(&mut self, low: u32, high: u32) -> u32 {
        debug_assert!(low <= high);
        let span = u64::from(high - low) + 1;
        low + (self.next() % span) as u32
    }

    /// Whole seconds in `low..=high`.
    pub fn seconds(&mut self, low: u32, high: u32) -> f64 {
        f64::from(self.range(low, high))
    }

    pub fn percent(&mut self, chance: u32) -> bool {
        self.range(1, 100) <= chance
    }
}
