//! The state of the terminal at one moment, in the form the user interface receives.

use serde::Serialize;

use crate::container::Container;
use crate::geometry::Geometry;
use crate::layout::{Slot, TerminalLayout};
use crate::yard::Yard;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalSnapshot {
    /// Always true as long as KAIWERK has no connection to a real terminal.
    pub simulated: bool,
    pub layout: TerminalLayout,
    pub geometry: Geometry,
    pub containers: Vec<ContainerView>,
    /// Next free position of every stack that is not full.
    pub free_slots: Vec<Slot>,
    pub capacity_teu: u32,
    pub used_teu: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContainerView {
    #[serde(flatten)]
    pub container: Container,
    /// Number of containers above that leave later and must be moved first.
    pub blocked_by: u16,
}

impl TerminalSnapshot {
    pub fn simulated(yard: &Yard) -> Self {
        let containers = yard
            .containers()
            .iter()
            .map(|container| ContainerView {
                blocked_by: yard.blockers(container).count() as u16,
                container: container.clone(),
            })
            .collect();
        Self {
            simulated: true,
            layout: yard.layout().clone(),
            geometry: Geometry::new(yard.layout()),
            containers,
            free_slots: yard.next_free_slots(),
            capacity_teu: yard.layout().capacity_teu(),
            used_teu: yard.used_teu(),
        }
    }
}
