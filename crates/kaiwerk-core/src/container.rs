//! Containers and their identification numbers.

use serde::Serialize;
use std::fmt;

use crate::layout::Slot;
use crate::pickup::Waiting;

/// Container number with a check digit as defined by ISO 6346, e.g. `KWDU1234565`.
#[derive(Debug, Clone, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize)]
#[serde(transparent)]
pub struct ContainerId(String);

impl ContainerId {
    /// Builds a number from an owner prefix (four capital letters) and a serial number.
    /// Returns `None` if either part does not fit the format.
    pub fn new(prefix: &str, serial: u32) -> Option<Self> {
        let valid_prefix = prefix.len() == 4 && prefix.bytes().all(|b| b.is_ascii_uppercase());
        if !valid_prefix || serial > 999_999 {
            return None;
        }
        let body = format!("{prefix}{serial:06}");
        let digit = check_digit(&body);
        Some(Self(format!("{body}{digit}")))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// Checks the format and the check digit.
    pub fn is_valid(&self) -> bool {
        let bytes = self.0.as_bytes();
        bytes.len() == 11
            && bytes[..4].iter().all(u8::is_ascii_uppercase)
            && bytes[4..].iter().all(u8::is_ascii_digit)
            && check_digit(&self.0[..10]) == u32::from(bytes[10] - b'0')
    }
}

impl fmt::Display for ContainerId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

/// ISO 6346: letters count from 10 upwards and skip multiples of 11, each position is
/// weighted with a power of two, and the sum is taken modulo 11 (10 becomes 0).
fn check_digit(body: &str) -> u32 {
    let sum: u32 = body
        .bytes()
        .enumerate()
        .map(|(position, byte)| {
            let value = if byte.is_ascii_digit() {
                u32::from(byte - b'0')
            } else {
                let index = u32::from(byte - b'A');
                10 + index + index.div_ceil(10)
            };
            value << position
        })
        .sum();
    sum % 11 % 10
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ContainerSize {
    /// 20 feet, one bay long.
    Twenty,
    /// 40 feet, two bays long.
    Forty,
}

impl ContainerSize {
    pub const fn bays(self) -> u16 {
        match self {
            Self::Twenty => 1,
            Self::Forty => 2,
        }
    }

    pub const fn teu(self) -> u32 {
        self.bays() as u32
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ContainerKind {
    Standard,
    /// Refrigerated, needs a power connection.
    Reefer,
    Empty,
}

/// How a container leaves the terminal.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Departure {
    Truck,
    Ship,
    Rail,
    /// Unpacked in the warehouse of the terminal.
    Warehouse,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Container {
    pub id: ContainerId,
    pub size: ContainerSize,
    pub kind: ContainerKind,
    pub weight_kg: u32,
    pub departure: Departure,
    /// Hours from now until it really leaves. Nobody knows this for a container with `pickup`.
    pub departs_in_hours: u16,
    /// Set if the receiver decides when a truck comes.
    #[serde(skip)]
    pub pickup: Option<Waiting>,
    /// Position in the yard. For 40-foot containers this is the lower of the two bays.
    pub slot: Slot,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_the_published_iso_6346_example() {
        // Example from the standard: CSQU 305438 has the check digit 3.
        let id = ContainerId::new("CSQU", 305_438).expect("valid parts");
        assert_eq!(id.as_str(), "CSQU3054383");
        assert!(id.is_valid());
    }

    #[test]
    fn rejects_malformed_parts() {
        assert_eq!(ContainerId::new("ABC", 1), None);
        assert_eq!(ContainerId::new("abcu", 1), None);
        assert_eq!(ContainerId::new("KWDU", 1_000_000), None);
    }

    #[test]
    fn detects_a_wrong_check_digit() {
        assert!(!ContainerId("CSQU3054384".into()).is_valid());
        assert!(!ContainerId("CSQU305438".into()).is_valid());
    }
}
