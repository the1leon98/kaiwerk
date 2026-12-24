//! Changing yard during the simulation: which container stands in which stack.

use crate::container::{ContainerKind, ContainerSize};
use crate::layout::{Slot, TerminalLayout};

pub struct Stacks {
    layout: TerminalLayout,
    /// Container indexes from bottom to top for every 20-foot stack.
    stacks: Vec<Vec<usize>>,
    offsets: Vec<usize>,
}

impl Stacks {
    pub fn new(layout: &TerminalLayout) -> Self {
        let mut offsets = Vec::with_capacity(layout.blocks.len());
        let mut total = 0;
        for block in &layout.blocks {
            offsets.push(total);
            total += usize::from(block.bays) * usize::from(block.rows);
        }
        Self {
            layout: layout.clone(),
            stacks: vec![Vec::new(); total],
            offsets,
        }
    }

    fn index(&self, block: u16, bay: u16, row: u16) -> usize {
        let rows = usize::from(self.layout.blocks[usize::from(block)].rows);
        self.offsets[usize::from(block)] + usize::from(bay) * rows + usize::from(row)
    }

    pub fn stack(&self, slot: Slot) -> &[usize] {
        &self.stacks[self.index(slot.block, slot.bay, slot.row)]
    }

    pub fn push(&mut self, container: usize, slot: Slot, size: ContainerSize) {
        for part in 0..size.bays() {
            let index = self.index(slot.block, slot.bay + part, slot.row);
            debug_assert_eq!(self.stacks[index].len(), usize::from(slot.tier));
            self.stacks[index].push(container);
        }
    }

    pub fn pop(&mut self, slot: Slot, size: ContainerSize) {
        for part in 0..size.bays() {
            let index = self.index(slot.block, slot.bay + part, slot.row);
            debug_assert_eq!(self.stacks[index].len(), usize::from(slot.tier) + 1);
            self.stacks[index].pop();
        }
    }

    /// Used share of a block, from 0 to 1.
    pub fn fill(&self, block: u16) -> f64 {
        let info = &self.layout.blocks[usize::from(block)];
        let start = self.offsets[usize::from(block)];
        let stacks = usize::from(info.bays) * usize::from(info.rows);
        let used: usize = self.stacks[start..start + stacks]
            .iter()
            .map(Vec::len)
            .sum();
        used as f64 / f64::from(info.capacity_teu())
    }

    /// Simple rule without looking ahead: the lowest suitable stack, then the nearest one.
    /// This is the baseline that a planner has to beat later.
    pub fn simple_slot(
        &self,
        block: u16,
        near_bay: u16,
        size: ContainerSize,
        kind: ContainerKind,
        avoid: Option<Slot>,
        sizes: &[ContainerSize],
    ) -> Option<Slot> {
        let info = &self.layout.blocks[usize::from(block)];
        let step = size.bays();
        let mut best: Option<((bool, u16, u16), Slot)> = None;
        for bay in (0..=info.bays - step).step_by(usize::from(step)) {
            if kind == ContainerKind::Reefer && !info.has_power(bay) {
                continue;
            }
            // Bays with power are the last choice for all others.
            let wasted = kind != ContainerKind::Reefer && info.has_power(bay);
            for row in 0..info.rows {
                if avoid.is_some_and(|a| a.row == row && a.bay / 2 == bay / 2) {
                    continue;
                }
                let own = &self.stacks[self.index(block, bay, row)];
                let tier = own.len() as u16;
                let fits = match own.last() {
                    Some(&below) => sizes[below] == size,
                    None => step == 1 || self.stacks[self.index(block, bay + 1, row)].is_empty(),
                };
                if !fits || tier >= info.tiers {
                    continue;
                }
                let distance = bay.abs_diff(near_bay);
                let rank = (wasted, tier, distance);
                if best.is_none_or(|(other, _)| rank < other) {
                    best = Some((
                        rank,
                        Slot {
                            block,
                            bay,
                            row,
                            tier,
                        },
                    ));
                }
            }
        }
        best.map(|(_, slot)| slot)
    }

    /// Number of containers of this size that still fit into a block.
    pub fn space(&self, block: u16, size: ContainerSize, sizes: &[ContainerSize]) -> u32 {
        let info = &self.layout.blocks[usize::from(block)];
        let mut space = 0;
        for bay in (0..=info.bays - size.bays()).step_by(usize::from(size.bays())) {
            for row in 0..info.rows {
                let own = &self.stacks[self.index(block, bay, row)];
                let fits = match own.last() {
                    Some(&below) => sizes[below] == size,
                    None => {
                        size == ContainerSize::Twenty
                            || self.stacks[self.index(block, bay + 1, row)].is_empty()
                    }
                };
                if fits {
                    space += u32::from(info.tiers) - own.len() as u32;
                }
            }
        }
        space
    }
}
