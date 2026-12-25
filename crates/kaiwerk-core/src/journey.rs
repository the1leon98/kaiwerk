//! The way of a container through the port as a list of steps, for example unloading, customs
//! and gate. The order follows the usual process in Hamburg in a simplified form. All times
//! and shares are invented.

use serde::Serialize;

use crate::container::Departure;

/// A step counts as done at its time.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Stage {
    /// Entry summary declaration, before the container is loaded abroad.
    Announced,
    /// Export declaration by the sender.
    ExportFiled,
    /// Number, seal and condition are checked at the gate.
    GateIn,
    RailIn,
    Discharged,
    /// Verified gross mass, needed before loading.
    Weighed,
    /// Condition of an empty container.
    Checked,
    Stored,
    /// Import declaration by the receiver.
    Declared,
    /// Customs decides about controls.
    Assessed,
    Xray,
    Inspected,
    Cleared,
    /// The shipping line allows the pick-up.
    Released,
    /// Customs allows the export.
    ExportCleared,
    /// Goods change ships and stay under customs supervision.
    Transit,
    /// Position on the ship is fixed.
    Planned,
    Loaded,
    Sailed,
    PickedUp,
    GateOut,
    OnTrain,
    TrainLeft,
    Unpacked,
    Depot,
    /// Not handled in this port.
    StaysOnBoard,
}

pub const STAGES: [Stage; 26] = [
    Stage::Announced,
    Stage::ExportFiled,
    Stage::GateIn,
    Stage::RailIn,
    Stage::Discharged,
    Stage::Weighed,
    Stage::Checked,
    Stage::Stored,
    Stage::Declared,
    Stage::Assessed,
    Stage::Xray,
    Stage::Inspected,
    Stage::Cleared,
    Stage::Released,
    Stage::ExportCleared,
    Stage::Transit,
    Stage::Planned,
    Stage::Loaded,
    Stage::Sailed,
    Stage::PickedUp,
    Stage::GateOut,
    Stage::OnTrain,
    Stage::TrainLeft,
    Stage::Unpacked,
    Stage::Depot,
    Stage::StaysOnBoard,
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Trade {
    Import,
    Export,
    Transshipment,
    Empty,
    /// Stays on the ship for another port.
    Through,
}

/// What customs decides after the risk analysis.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Check {
    None,
    Xray,
    /// X-ray picture first, then the container is opened.
    Inspection,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Origin {
    Ship,
    Truck,
    Rail,
}

/// Number of different goods and foreign ports. Their names belong to the user interface.
pub const GOODS: u32 = 12;
pub const PORTS: u32 = 10;

/// Papers of a container and its steps as `[index in STAGES, seconds or null]`.
#[derive(Debug, Clone, Serialize)]
pub struct Cargo {
    pub trade: Trade,
    pub origin: Origin,
    pub check: Check,
    pub goods: u32,
    pub port: u32,
    /// Known for import containers that a truck fetches.
    pub receiver: Option<u32>,
    pub steps: Vec<(usize, Option<i64>)>,
}

/// Collects the times while the day is simulated.
#[derive(Debug, Clone)]
pub struct Record {
    pub trade: Trade,
    pub origin: Origin,
    pub check: Check,
    pub goods: u32,
    pub port: u32,
    pub receiver: Option<u32>,
    pub departure: Departure,
    times: Vec<(Stage, f64)>,
}

impl Record {
    pub fn new(trade: Trade, origin: Origin, departure: Departure, goods: u32, port: u32) -> Self {
        Self {
            trade,
            origin,
            check: Check::None,
            goods,
            port,
            receiver: None,
            departure,
            times: Vec::new(),
        }
    }

    /// Notes the first time a step was done.
    pub fn mark(&mut self, stage: Stage, t: f64) {
        if self.time(stage).is_none() {
            self.times.push((stage, t));
        }
    }

    pub fn time(&self, stage: Stage) -> Option<f64> {
        self.times.iter().find(|(s, _)| *s == stage).map(|x| x.1)
    }

    /// All steps from start to end, also those that are still to come.
    fn stages(&self) -> Vec<Stage> {
        let mut list = match (self.trade, self.origin) {
            (Trade::Through, _) => return vec![Stage::Announced, Stage::StaysOnBoard],
            (Trade::Empty, Origin::Ship) => vec![Stage::Discharged, Stage::Checked],
            (Trade::Empty, Origin::Rail) => vec![Stage::RailIn, Stage::Checked],
            (Trade::Empty, Origin::Truck) => vec![Stage::GateIn, Stage::Checked],
            (_, Origin::Ship) => vec![Stage::Announced, Stage::Discharged],
            (_, Origin::Truck) => vec![Stage::ExportFiled, Stage::GateIn, Stage::Weighed],
            (_, Origin::Rail) => vec![Stage::ExportFiled, Stage::RailIn, Stage::Weighed],
        };
        list.push(Stage::Stored);
        match self.trade {
            Trade::Import => {
                list.extend([Stage::Declared, Stage::Assessed]);
                if self.check != Check::None {
                    list.push(Stage::Xray);
                }
                if self.check == Check::Inspection {
                    list.push(Stage::Inspected);
                }
                list.extend([Stage::Cleared, Stage::Released]);
            }
            Trade::Export => list.push(Stage::ExportCleared),
            Trade::Transshipment => list.push(Stage::Transit),
            Trade::Empty | Trade::Through => {}
        }
        list.extend_from_slice(match self.departure {
            Departure::Ship => &[Stage::Planned, Stage::Loaded, Stage::Sailed],
            Departure::Truck => &[Stage::PickedUp, Stage::GateOut],
            Departure::Rail => &[Stage::OnTrain, Stage::TrainLeft],
            Departure::Warehouse => &[Stage::Unpacked, Stage::Depot],
        });
        list
    }

    pub fn finish(self) -> Cargo {
        let steps = self
            .stages()
            .into_iter()
            .map(|stage| {
                let index = STAGES.iter().position(|s| *s == stage).unwrap_or(0);
                (index, self.time(stage).map(|t| t.round() as i64))
            })
            .collect();
        Cargo {
            trade: self.trade,
            origin: self.origin,
            check: self.check,
            goods: self.goods,
            port: self.port,
            receiver: self.receiver,
            steps,
        }
    }
}
