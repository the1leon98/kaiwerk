import { expect, it } from 'vitest';
import { clock, dayOf, hasPower, slotLabel, slotPoint } from './model';
import { small } from './testData';

const { layout } = small.start;

it('names positions and knows where power is available', () => {
  expect(slotLabel(layout, { block: 1, bay: 2, row: 0, tier: 1 })).toBe('B-03-1-2');
  expect(hasPower(layout, { block: 0, bay: 2, row: 0, tier: 0 })).toBe(true);
  expect(hasPower(layout, { block: 0, bay: 1, row: 0, tier: 0 })).toBe(false);
});

it('places a 40-foot container in the middle of its two bays', () => {
  const slot = { block: 0, bay: 0, row: 0, tier: 1 };
  expect(slotPoint(small.start, slot, 2)).toEqual({ x: 10, y: 2.6, z: 16.5 });
});

it('starts the clock at six', () => {
  expect(clock(0)).toBe('06:00');
  expect(clock(3 * 3600 + 125)).toBe('09:02');
  expect(clock(20 * 3600)).toBe('02:00');
});

it('shows times of other days', () => {
  expect([clock(0), dayOf(0)]).toEqual(['06:00', 0]);
  expect([clock(-7 * 3600), dayOf(-7 * 3600)]).toEqual(['23:00', -1]);
  expect([clock(18 * 3600), dayOf(18 * 3600)]).toEqual(['00:00', 1]);
});
