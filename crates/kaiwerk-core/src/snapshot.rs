//! The state of the terminal at one moment, in the form the user interface receives.

use serde::Serialize;

use crate::container::Container;
use crate::forecast::Model;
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
    /// With the expected departure instead of the real one.
    #[serde(flatten)]
    pub container: Container,
    /// See `Arrival::typical_hours`.
    pub typical_hours: Option<f64>,
    /// Number of containers above that leave later and must be moved first.
    pub blocked_by: u16,
}

impl TerminalSnapshot {
    pub fn simulated(yard: &Yard, model: &Model) -> Self {
        let typical = |container: &Container| {
            let waiting = container.pickup?;
            Some((model.typical(&waiting.consignment), waiting.hours))
        };
        let expected = |container: &Container| match typical(container) {
            Some((typical, hours)) => model.expect(typical, -f64::from(hours), 0.0).hour(),
            None => container.departs_in_hours,
        };
        let containers = yard
            .containers()
            .iter()
            .map(|container| {
                let leaves = expected(container);
                let later = |above: &&Container| expected(above) > leaves;
                ContainerView {
                    typical_hours: typical(container).map(|(hours, _)| hours),
                    blocked_by: yard.above(container).filter(later).count() as u16,
                    container: Container {
                        departs_in_hours: leaves,
                        ..container.clone()
                    },
                }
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
