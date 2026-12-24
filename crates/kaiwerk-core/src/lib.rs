//! Terminal model of KAIWERK.
//!
//! This crate is the single source of truth for terminal data. The user interface
//! only displays what this crate returns.

pub mod container;
pub mod demo;
pub mod geometry;
pub mod layout;
mod rng;
pub mod simulation;
pub mod snapshot;
mod stacks;
pub mod yard;

pub use container::{Container, ContainerId, ContainerKind, ContainerSize, Departure};
pub use layout::{Block, Slot, TerminalLayout};
pub use snapshot::TerminalSnapshot;
pub use yard::{Yard, YardError};
