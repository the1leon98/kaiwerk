//! Changing yard during the simulation: which container stands in which stack.

use crate::container::{ContainerKind, ContainerSize};
use crate::layout::{Slot, TerminalLayout};

/// 20-foot containers do not start new stacks on the ground if fewer places are left for 40 feet.
const KEEP: u32 = 20;

/// The next free place of a stack that is not full.
pub struct FreePlace<'a> {
    pub slot: Slot,
    /// Containers below, from bottom to top.
    pub stack: &'a [usize],
    /// The container does not need the power connection of this place.
    pub wasted: bool,
}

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

    /// Whether a 20-foot container in this empty bay takes away a place for 40 feet.
    fn starts_pair(&self, block: u16, bay: u16, row: u16) -> bool {
        let info = &self.layout.blocks[usize::from(block)];
        let other = bay ^ 1;
        other < info.bays && self.stacks[self.index(block, other, row)].is_empty()
    }

    /// Calls `visit` for every place in a block where the container may stand.
    pub fn places<'a>(
        &'a self,
        block: u16,
        size: ContainerSize,
        kind: ContainerKind,
        avoid: Option<Slot>,
        sizes: &[ContainerSize],
        mut visit: impl FnMut(FreePlace<'a>),
    ) {
        let info = &self.layout.blocks[usize::from(block)];
        let step = size.bays();
        let crowded = step == 1 && self.space(block, ContainerSize::Forty, sizes) <= KEEP;
        for bay in (0..=info.bays - step).step_by(usize::from(step)) {
            if kind == ContainerKind::Reefer && !info.has_power(bay) {
                continue;
            }
            let wasted = kind != ContainerKind::Reefer && info.has_power(bay);
            for row in 0..info.rows {
                if avoid.is_some_and(|a| a.row == row && a.bay / 2 == bay / 2) {
                    continue;
                }
                let stack = &self.stacks[self.index(block, bay, row)];
                let tier = stack.len() as u16;
                let fits = match stack.last() {
                    Some(&below) => sizes[below] == size,
                    None if step == 1 => !(crowded && self.starts_pair(block, bay, row)),
                    None => self.stacks[self.index(block, bay + 1, row)].is_empty(),
                };
                if fits && tier < info.tiers {
                    let slot = Slot {
                        block,
                        bay,
                        row,
                        tier,
                    };
                    visit(FreePlace {
                        slot,
                        stack,
                        wasted,
                    });
                }
            }
        }
    }

    /// Simple rule without looking ahead: the lowest suitable stack, then the nearest one.
    /// This is the baseline for the planner. Bays with power are the last choice for all others.
    pub fn simple_slot(
        &self,
        block: u16,
        near_bay: u16,
        size: ContainerSize,
        kind: ContainerKind,
        avoid: Option<Slot>,
        sizes: &[ContainerSize],
    ) -> Option<Slot> {
        let mut best: Option<((bool, u16, u16), Slot)> = None;
        self.places(block, size, kind, avoid, sizes, |place| {
            let slot = place.slot;
            let rank = (place.wasted, slot.tier, slot.bay.abs_diff(near_bay));
            if best.is_none_or(|(other, _)| rank < other) {
                best = Some((rank, slot));
            }
        });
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
