//! Learns from past pickups when a container will be fetched.
//!
//! The model is a table of factors: usual hours × factor of the goods × factor of the receiver,
//! and so on. It was chosen because every forecast can be explained with its factors. The
//! factors are not set by hand, they come from the past pickups.

use std::sync::LazyLock;

use serde::Serialize;

use crate::journey::PORTS;
use crate::pickup::{CATEGORIES, Consignment, Past, RECEIVERS, history};

/// Number of past pickups the model learns from.
pub const PICKUPS: usize = 6000;
/// The newest pickups are kept back to test a model that has not seen them.
const TESTED: usize = PICKUPS / 5;
/// The factors depend on each other, so they are adjusted in turns.
const ROUNDS: usize = 12;
/// A receiver with few pickups stays close to the average, as if it had this many usual ones.
const CAUTION: f64 = 4.0;
/// Steps in which the spread of the past pickups is kept.
const STEPS: usize = 40;
/// If a container has waited longer than nearly all others, nothing can be learned about it.
/// It is then expected within a day.
const LONGEST: f64 = 0.96;

/// What the terminal expects for a container, in hours from the start of the day.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Expected {
    pub leaves: f64,
    /// Zero for a planned departure. Two of three pickups happen within this time around it.
    pub spread: f64,
}

impl Expected {
    pub const fn planned(hours: u16) -> Self {
        Self {
            leaves: hours as f64,
            spread: 0.0,
        }
    }

    pub fn hour(self) -> u16 {
        self.leaves.round() as u16
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Model {
    /// Usual hours from storage to pickup.
    pub usual: f64,
    /// Factors by kind of goods, receiver, port of origin and size.
    pub goods: Vec<f64>,
    pub receivers: Vec<f64>,
    pub ports: Vec<f64>,
    pub sizes: Vec<f64>,
    /// Real hours divided by typical hours, in even steps from the earliest to the latest pickup.
    pub ratios: Vec<f64>,
}

/// How far off forecasts were for pickups that the model did not know.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Quality {
    pub learned_from: usize,
    pub tested_on: usize,
    /// Mean error in hours, with the same average for all containers and with the model.
    pub average_error: f64,
    pub error: f64,
}

/// The model and its test, as the user interface shows them.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Knowledge {
    pub model: Model,
    pub quality: Quality,
}

fn features(consignment: &Consignment) -> [usize; 4] {
    [
        consignment.category(),
        consignment.receiver as usize,
        consignment.port as usize,
        usize::from(consignment.size.bays()) - 1,
    ]
}

impl Model {
    /// The same expectation for every container, without learning any differences.
    pub fn average(past: &[Past]) -> Self {
        let sum: f64 = past.iter().map(|pickup| pickup.hours).sum();
        let mut model = Self {
            usual: sum / past.len().max(1) as f64,
            goods: vec![1.0; CATEGORIES as usize],
            receivers: vec![1.0; RECEIVERS as usize],
            ports: vec![1.0; PORTS as usize],
            sizes: vec![1.0; 2],
            ratios: Vec::new(),
        };
        model.measure_spread(past);
        model
    }

    /// Adjusts every factor until the forecasts of its group fit the past on average.
    pub fn learn(past: &[Past]) -> Self {
        let mut model = Self::average(past);
        for _ in 0..ROUNDS {
            for feature in 0..4 {
                let groups = model.factors(feature).len();
                let mut sums = vec![(0.0, 0.0); groups];
                for pickup in past {
                    let group = features(&pickup.consignment)[feature];
                    let others = model.typical(&pickup.consignment) / model.factors(feature)[group];
                    sums[group].0 += pickup.hours;
                    sums[group].1 += others;
                }
                let caution = CAUTION * model.usual;
                for (factor, (real, others)) in model.factors(feature).iter_mut().zip(sums) {
                    *factor = (real + caution) / (others + caution);
                }
            }
        }
        model.measure_spread(past);
        model
    }

    fn factors(&mut self, feature: usize) -> &mut Vec<f64> {
        match feature {
            0 => &mut self.goods,
            1 => &mut self.receivers,
            2 => &mut self.ports,
            _ => &mut self.sizes,
        }
    }

    fn measure_spread(&mut self, past: &[Past]) {
        let ratio = |pickup: &Past| pickup.hours / self.typical(&pickup.consignment);
        let mut ratios: Vec<f64> = past.iter().map(ratio).collect();
        ratios.sort_by(f64::total_cmp);
        self.ratios = (0..=STEPS)
            .filter_map(|step| ratios.get(step * ratios.len().saturating_sub(1) / STEPS))
            .copied()
            .collect();
    }

    /// Typical hours from storage to pickup for such a container.
    pub fn typical(&self, consignment: &Consignment) -> f64 {
        let [goods, receiver, port, size] = features(consignment);
        self.usual
            * self.goods[goods]
            * self.receivers[receiver]
            * self.ports[port]
            * self.sizes[size]
    }

    /// Hours until `share` of all such containers are fetched, if this one has already waited.
    /// Those that were fetched sooner do not count any more. See `hoursLeft` in forecast.ts.
    pub fn hours_left(&self, typical: f64, waited: f64, share: f64) -> f64 {
        let last = self.ratios.len() - 1;
        let now = waited / typical;
        let next = self.ratios.partition_point(|&ratio| ratio <= now);
        let gone = match next {
            0 => 0.0,
            _ if next > last => 1.0,
            _ => {
                let (a, b) = (self.ratios[next - 1], self.ratios[next]);
                (next as f64 - 1.0 + (now - a) / (b - a)) / last as f64
            }
        };
        if gone > LONGEST {
            return 24.0 * share;
        }
        let at = (gone + (1.0 - gone) * share) * last as f64;
        let index = (at as usize).min(last - 1);
        let (a, b) = (self.ratios[index], self.ratios[index + 1]);
        ((a + (b - a) * (at - index as f64)) * typical - waited).max(0.0)
    }

    /// Expected pickup of a container that was put into the yard at `stored`, in hours.
    pub fn expect(&self, typical: f64, stored: f64, now: f64) -> Expected {
        let left = |share| self.hours_left(typical, (now - stored).max(0.0), share);
        Expected {
            leaves: now + left(0.5),
            spread: (left(0.84) - left(0.16)) / 2.0,
        }
    }
}

fn mean_error(model: &Model, past: &[Past]) -> f64 {
    let error = |pickup: &Past| {
        let typical = model.typical(&pickup.consignment);
        (model.hours_left(typical, 0.0, 0.5) - pickup.hours).abs()
    };
    past.iter().map(error).sum::<f64>() / past.len().max(1) as f64
}

/// Learned from all past pickups. The test uses a model that only knows the older ones.
pub static LEARNED: LazyLock<Knowledge> = LazyLock::new(|| {
    let past = history(PICKUPS);
    let (older, newer) = past.split_at(PICKUPS - TESTED);
    Knowledge {
        quality: Quality {
            learned_from: older.len(),
            tested_on: newer.len(),
            average_error: mean_error(&Model::average(older), newer),
            error: mean_error(&Model::learn(older), newer),
        },
        model: Model::learn(&past),
    }
});

/// Only knows the average of the same pickups. This is the baseline for the learned model.
pub static UNLEARNED: LazyLock<Model> = LazyLock::new(|| Model::average(&history(PICKUPS)));
