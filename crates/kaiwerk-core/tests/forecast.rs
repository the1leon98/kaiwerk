use kaiwerk_core::forecast::{LEARNED, Model, PICKUPS};
use kaiwerk_core::pickup::{Past, history};

fn past() -> Vec<Past> {
    history(PICKUPS)
}

#[test]
fn forecasts_are_much_better_than_the_average() {
    let quality = LEARNED.quality;
    assert_eq!(quality.learned_from + quality.tested_on, PICKUPS);
    assert!(quality.error < 0.65 * quality.average_error, "{quality:?}");
}

/// The size plays no role in the invented world, the goods do.
#[test]
fn finds_what_matters_and_ignores_the_rest() {
    let model = &LEARNED.model;
    for size in &model.sizes {
        assert!((size - 1.0).abs() < 0.05, "{size}");
    }
    let widest = |factors: &[f64]| {
        let (low, high) = factors
            .iter()
            .fold((f64::MAX, 0.0_f64), |(a, b), &x| (a.min(x), b.max(x)));
        high / low
    };
    assert!(widest(&model.goods) > 2.0);
    assert!(widest(&model.receivers) > 1.8);
}

/// The table in the interface says that 8 of 10 pickups are within a range.
#[test]
fn ranges_hold_for_unknown_pickups() {
    let past = past();
    let (older, newer) = past.split_at(PICKUPS * 4 / 5);
    let model = Model::learn(older);
    for waited in [0.0, 48.0] {
        let known: Vec<_> = newer
            .iter()
            .filter(|pickup| pickup.hours > waited)
            .collect();
        let inside = known.iter().filter(|pickup| {
            let typical = model.typical(&pickup.consignment);
            let left = |share| model.hours_left(typical, waited, share);
            (left(0.1)..=left(0.9)).contains(&(pickup.hours - waited))
        });
        let share = inside.count() as f64 / known.len() as f64;
        assert!((0.75..0.85).contains(&share), "after {waited} h: {share}");
    }
}

#[test]
fn a_new_receiver_counts_as_average() {
    let few: Vec<Past> = past()
        .into_iter()
        .filter(|pickup| pickup.consignment.receiver != 7)
        .collect();
    assert!((Model::learn(&few).receivers[7] - 1.0).abs() < 1e-9);
}

#[test]
fn never_expects_the_past() {
    let model = &LEARNED.model;
    for typical in [20.0, 60.0, 200.0] {
        for waited in 0..500 {
            for share in [0.0, 0.1, 0.5, 0.9, 1.0] {
                let left = model.hours_left(typical, f64::from(waited), share);
                assert!((0.0..=typical * 4.0 + 24.0).contains(&left), "{left}");
            }
        }
    }
}
