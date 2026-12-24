//! The yard: which container stands where, and the rules for stacking.

use std::collections::{HashMap, HashSet};
use std::fmt;

use crate::container::{Container, ContainerId, ContainerKind, ContainerSize};
use crate::layout::{Slot, TerminalLayout};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum YardError {
    /// The position does not exist in this terminal.
    OutsideYard(ContainerId),
    /// Another container already stands there.
    SlotTaken(ContainerId),
    /// Nothing below to stand on.
    Floating(ContainerId),
    /// 20-foot and 40-foot containers must not share a stack.
    MixedSizes(ContainerId),
    /// A refrigerated container needs a bay with a power connection.
    NoPower(ContainerId),
    DuplicateId(ContainerId),
}

impl fmt::Display for YardError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::OutsideYard(id) => write!(f, "{id}: position is outside the yard"),
            Self::SlotTaken(id) => write!(f, "{id}: position is already taken"),
            Self::Floating(id) => write!(f, "{id}: no container below"),
            Self::MixedSizes(id) => write!(f, "{id}: 20-foot and 40-foot containers in one stack"),
            Self::NoPower(id) => write!(f, "{id}: no power connection at this bay"),
            Self::DuplicateId(id) => write!(f, "{id}: number is used twice"),
        }
    }
}

impl std::error::Error for YardError {}

/// A valid yard. It can only be built from containers that follow all stacking rules.
#[derive(Debug, Clone)]
pub struct Yard {
    layout: TerminalLayout,
    containers: Vec<Container>,
    occupied: HashMap<Slot, usize>,
}

impl Yard {
    pub fn new(layout: TerminalLayout, mut containers: Vec<Container>) -> Result<Self, YardError> {
        // Lower tiers first, so the order of the input does not matter.
        containers.sort_by_key(|c| (c.slot.block, c.slot.bay, c.slot.row, c.slot.tier));
        let mut order: Vec<usize> = (0..containers.len()).collect();
        order.sort_by_key(|&index| containers[index].slot.tier);

        let mut ids = HashSet::with_capacity(containers.len());
        let mut occupied: HashMap<Slot, usize> = HashMap::with_capacity(containers.len() * 2);
        for index in order {
            let container = &containers[index];
            let id = || container.id.clone();
            if !ids.insert(&container.id) {
                return Err(YardError::DuplicateId(id()));
            }
            let slot = container.slot;
            let block = layout
                .blocks
                .get(usize::from(slot.block))
                .ok_or_else(|| YardError::OutsideYard(id()))?;
            let inside = u32::from(slot.bay) + u32::from(container.size.bays())
                <= u32::from(block.bays)
                && slot.row < block.rows
                && slot.tier < block.tiers;
            if !inside {
                return Err(YardError::OutsideYard(id()));
            }
            if container.kind == ContainerKind::Reefer && !block.has_power(slot.bay) {
                return Err(YardError::NoPower(id()));
            }
            for part in covered_slots(container) {
                if occupied.contains_key(&part) {
                    return Err(YardError::SlotTaken(id()));
                }
            }
            if slot.tier > 0 {
                let below = Slot {
                    tier: slot.tier - 1,
                    ..slot
                };
                let support = occupied
                    .get(&below)
                    .map(|&i| &containers[i])
                    .ok_or_else(|| YardError::Floating(id()))?;
                if support.size != container.size || support.slot.bay != slot.bay {
                    return Err(YardError::MixedSizes(id()));
                }
            }
            occupied.extend(covered_slots(container).map(|part| (part, index)));
        }
        Ok(Self {
            layout,
            containers,
            occupied,
        })
    }

    pub fn layout(&self) -> &TerminalLayout {
        &self.layout
    }

    /// Containers ordered by block, bay, row and tier.
    pub fn containers(&self) -> &[Container] {
        &self.containers
    }

    pub fn at(&self, slot: Slot) -> Option<&Container> {
        self.occupied.get(&slot).map(|&i| &self.containers[i])
    }

    pub fn used_teu(&self) -> u32 {
        self.containers.iter().map(|c| c.size.teu()).sum()
    }

    /// The next free position of every stack that is not full, per 20-foot bay.
    pub fn next_free_slots(&self) -> Vec<Slot> {
        let mut free = Vec::new();
        for (block_index, block) in (0u16..).zip(&self.layout.blocks) {
            for bay in 0..block.bays {
                for row in 0..block.rows {
                    let next = (0..block.tiers)
                        .map(|tier| Slot {
                            block: block_index,
                            bay,
                            row,
                            tier,
                        })
                        .find(|slot| !self.occupied.contains_key(slot));
                    free.extend(next);
                }
            }
        }
        free
    }

    /// Containers above `container` that leave later and must be moved out of the way.
    pub fn blockers<'a>(&'a self, container: &'a Container) -> impl Iterator<Item = &'a Container> {
        let tiers = self.layout.blocks[usize::from(container.slot.block)].tiers;
        (container.slot.tier + 1..tiers)
            .map_while(move |tier| {
                self.at(Slot {
                    tier,
                    ..container.slot
                })
            })
            .filter(move |above| above.departs_in_hours > container.departs_in_hours)
    }
}

fn covered_slots(container: &Container) -> impl Iterator<Item = Slot> + use<> {
    let slot = container.slot;
    let second = (container.size == ContainerSize::Forty).then(|| Slot {
        bay: slot.bay + 1,
        ..slot
    });
    std::iter::once(slot).chain(second)
}
