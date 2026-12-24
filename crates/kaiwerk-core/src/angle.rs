//! Angles and distances with the same result on every computer.
//!
//! The functions of the standard library come from the operating system and may differ in the last
//! digit. The simulation compares times and places, so one digit can change a whole day. The
//! functions here only use basic operations, whose results are fixed by IEEE 754.

use std::f64::consts::{FRAC_PI_2, PI};

/// The part of π/2 that does not fit into [`FRAC_PI_2`].
const REST: f64 = 6.123_233_995_736_766e-17;

pub trait Angle {
    fn sine_cosine(self) -> (f64, f64);
    fn sine(self) -> f64;
    fn cosine(self) -> f64;
    fn tangent(self) -> f64;
    fn arc_tangent(self) -> f64;
    /// Angle of a step to the side (`self`) and `ahead`, from -π to π.
    fn direction(self, ahead: f64) -> f64;
    /// Length of a step along two axes.
    fn distance(self, other: f64) -> f64;
}

impl Angle for f64 {
    fn sine_cosine(self) -> (f64, f64) {
        let quarter = (self / FRAC_PI_2).round();
        let x = self - quarter * FRAC_PI_2 - quarter * REST;
        let (sin, cos) = (series(x, 2.0) * x, series(x, 1.0));
        // Quarter turns only swap the two values and their signs.
        let turn = quarter.rem_euclid(4.0);
        if turn < 0.5 {
            (sin, cos)
        } else if turn < 1.5 {
            (cos, -sin)
        } else if turn < 2.5 {
            (-sin, -cos)
        } else {
            (-cos, sin)
        }
    }

    fn sine(self) -> f64 {
        self.sine_cosine().0
    }

    fn cosine(self) -> f64 {
        self.sine_cosine().1
    }

    fn tangent(self) -> f64 {
        let (sin, cos) = self.sine_cosine();
        sin / cos
    }

    fn arc_tangent(self) -> f64 {
        if self.abs() > 1.0 {
            return FRAC_PI_2.copysign(self) - (1.0 / self).arc_tangent();
        }
        // Halving the angle twice makes the series short.
        let half = |x: f64| x / (1.0 + (1.0 + x * x).sqrt());
        let x = half(half(self));
        let square = -x * x;
        let mut sum = 0.0;
        for step in (0..14).rev() {
            sum = sum * square + 1.0 / (2.0 * f64::from(step) + 1.0);
        }
        4.0 * x * sum
    }

    fn direction(self, ahead: f64) -> f64 {
        if ahead > 0.0 {
            (self / ahead).arc_tangent()
        } else if ahead < 0.0 {
            (self / ahead).arc_tangent() + PI.copysign(self)
        } else if self == 0.0 {
            0.0
        } else {
            FRAC_PI_2.copysign(self)
        }
    }

    fn distance(self, other: f64) -> f64 {
        (self * self + other * other).sqrt()
    }
}

/// Taylor series of the cosine (`first` = 1) or of the sine divided by x (`first` = 2).
fn series(x: f64, first: f64) -> f64 {
    let square = -x * x;
    let mut sum = 1.0;
    for step in (0..9).rev() {
        let n = first + 2.0 * f64::from(step);
        sum = 1.0 + sum * square / (n * (n + 1.0));
    }
    sum
}

#[cfg(test)]
#[allow(clippy::disallowed_methods)]
mod tests {
    use super::Angle;

    #[test]
    fn matches_the_standard_library() {
        for step in -2000..=2000 {
            let x = f64::from(step) * 0.0101;
            let (sin, cos) = x.sine_cosine();
            assert!((sin - x.sin()).abs() < 1e-14, "sine of {x}");
            assert!((cos - x.cos()).abs() < 1e-14, "cosine of {x}");
            assert!(
                (x.arc_tangent() - x.atan()).abs() < 1e-14,
                "arc tangent of {x}"
            );
            assert!((x.distance(3.0) - x.hypot(3.0)).abs() < 1e-13);
        }
        for (side, ahead) in [
            (1.0, 2.0),
            (1.0, -2.0),
            (-1.0, -2.0),
            (-1.0, 0.0),
            (0.0, -1.0),
            (0.0, 1.0),
        ] {
            let (own, known) = (f64::direction(side, ahead), f64::atan2(side, ahead));
            assert!((own - known).abs() < 1e-14, "direction of {side}, {ahead}");
        }
    }
}
