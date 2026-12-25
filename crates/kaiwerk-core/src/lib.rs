//! Terminal model of KAIWERK.
//!
//! This crate is the single source of truth for terminal data. The user interface
//! only displays what this crate returns.

mod angle;
pub mod container;
pub mod demo;
pub mod fleet;
pub mod forecast;
pub mod geometry;
pub mod journey;
pub mod layout;
pub mod pickup;
pub mod planner;
mod rng;
pub mod simulation;
pub mod snapshot;
mod stacks;
pub mod warehouse;
pub mod yard;

pub use container::{Container, ContainerId, ContainerKind, ContainerSize, Departure};
pub use layout::{Block, BlockKind, Slot, TerminalLayout};
pub use snapshot::TerminalSnapshot;
pub use yard::{Yard, YardError};
