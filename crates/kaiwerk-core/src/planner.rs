//! Chooses positions in the yard so that few containers have to be moved out of the way later.
//!
//! The planner only knows what a terminal knows: which container stands where and when it is
//! planned to leave. It does not know the hours in which customs or a truck change that plan.

use serde::{Deserialize, Serialize};

use crate::container::{ContainerKind, ContainerSize};
use crate::layout::Slot;
use crate::stacks::Stacks;

/// All losses are given in seconds of crane work, so that they can be compared with distances
/// and with the time until a crane is free.
///
/// One extra move takes a block crane about two minutes. It also delays a waiting truck or ship,
/// therefore it counts much more.
const EXTRA_MOVE: f64 = 2400.0;
/// If an extra move cannot be avoided, a late one is better: until then other containers leave.
const SOONER: f64 = 8.0;
/// Ships, trains and trucks are not punctual. The risk of an extra move falls to a quarter
/// when the container below leaves this many hours later.
const DELAY: f64 = 20.0;
/// Per hour between two departures. A tight fit keeps the good places for other containers.
const LOOSE: f64 = 5.0;
/// An empty stack counts like a departure that is this many hours later.
const EMPTY_STACK: f64 = 70.0;
const LONGEST_GAP: f64 = 100.0;
/// A place with a power connection for a container that does not need it.
const WASTED_POWER: f64 = 900.0;
/// Time a crane needs per bay.
const PER_BAY: f64 = 2.2;

/// What a person decided about the suggestions of the planner.
#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct Decision {
    /// Second of the day from which it counts. Everything before stays as it was.
    pub from: f64,
    /// Number of the container, or nothing for all containers without their own decision.
    pub container: Option<String>,
    pub accept: bool,
}

/// Whether a suggestion is used for a container at a time. Without a decision it is not.
pub fn is_accepted(decisions: &[Decision], container: &str, now: f64) -> bool {
    let last = |own: bool| {
        decisions
            .iter()
            .rev()
            .filter(|decision| decision.from <= now)
            .find(|decision| match &decision.container {
                Some(id) => own && id == container,
                None => !own,
            })
            .map(|decision| decision.accept)
    };
    last(true).or_else(|| last(false)).unwrap_or(false)
}

/// A position and what stands below it.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Position {
    pub slot: Slot,
    /// Planned departure of the first container below, in hours from the start of the day.
    pub below_leaves: Option<u16>,
}

/// One new container for which the planner knows a better position than the simple rule.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Suggestion {
    pub container: usize,
    /// Time at which the position has to be fixed.
    pub at: f64,
    pub planned: Position,
    pub simple: Position,
    /// Whether the planned position was used.
    pub accepted: bool,
}

/// The container that needs a position.
#[derive(Debug, Clone, Copy)]
pub struct Load {
    pub size: ContainerSize,
    pub kind: ContainerKind,
    /// Planned departure in hours from the start of the day.
    pub leaves: u16,
    /// Current time in hours. Whatever should have left before can leave at any moment.
    pub now: f64,
}

/// Risk that a container has to be moved because one below leaves first.
fn risk(load: Load, first: u16) -> f64 {
    let gap = f64::from(first).max(load.now) - f64::from(load.leaves).max(load.now);
    if gap < 0.0 {
        1.0
    } else {
        let rest = DELAY / (DELAY + gap);
        0.5 * rest * rest
    }
}

/// Best position in a block and its loss.
pub fn best_slot(
    stacks: &Stacks,
    block: u16,
    near_bay: u16,
    load: Load,
    avoid: Option<Slot>,
    sizes: &[ContainerSize],
    leaves: &[u16],
) -> Option<(f64, Slot)> {
    let mut best: Option<(f64, Slot)> = None;
    stacks.places(block, load.size, load.kind, avoid, sizes, |place| {
        let mut loss = f64::from(place.slot.bay.abs_diff(near_bay)) * PER_BAY;
        if place.wasted {
            loss += WASTED_POWER;
        }
        loss += match first_departure(place.stack, leaves) {
            None => EMPTY_STACK * LOOSE,
            Some(first) => {
                let gap = f64::from(first.saturating_sub(load.leaves)).min(LONGEST_GAP);
                let wait = (f64::from(first) - load.now).clamp(0.0, LONGEST_GAP);
                gap * LOOSE + risk(load, first) * (EXTRA_MOVE - wait * SOONER)
            }
        };
        if best.is_none_or(|(other, _)| loss < other) {
            best = Some((loss, place.slot));
        }
    });
    best
}

pub fn first_departure(stack: &[usize], leaves: &[u16]) -> Option<u16> {
    stack.iter().map(|&container| leaves[container]).min()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn decision(from: f64, container: Option<&str>, accept: bool) -> Decision {
        Decision {
            from,
            container: container.map(Into::into),
            accept,
        }
    }

    #[test]
    fn nothing_is_accepted_without_a_decision() {
        assert!(!is_accepted(&[], "A", 100.0));
        assert!(!is_accepted(&[decision(200.0, None, true)], "A", 100.0));
    }

    #[test]
    fn the_last_decision_counts_and_the_own_one_is_stronger() {
        let list = [
            decision(0.0, Some("A"), false),
            decision(10.0, None, true),
            decision(20.0, Some("B"), true),
            decision(30.0, None, false),
        ];
        assert!(!is_accepted(&list, "A", 15.0));
        assert!(is_accepted(&list, "C", 15.0));
        assert!(!is_accepted(&list, "C", 35.0));
        assert!(is_accepted(&list, "B", 35.0));
    }

    #[test]
    fn a_tight_fit_is_riskier_than_a_loose_one() {
        let load = Load {
            size: ContainerSize::Forty,
            kind: ContainerKind::Standard,
            leaves: 10,
            now: 5.0,
        };
        assert!(risk(load, 9) > risk(load, 10));
        assert!(risk(load, 10) > risk(load, 30));
        // Both are late, so nobody knows which one is fetched first.
        let late = Load { now: 20.0, ..load };
        assert!((risk(late, 8) - 0.5).abs() < 1e-9);
    }
}
