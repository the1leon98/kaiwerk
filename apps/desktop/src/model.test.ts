import { describe, expect, it } from 'vitest';
import fixture from '../fixtures/demo.json';
import {
  blockFill,
  hasPower,
  isUrgent,
  moveSelection,
  searchContainers,
  slotLabel,
  type Container,
  type Selection,
  type TerminalSnapshot,
} from './model';

const demo = fixture as TerminalSnapshot;

function container(id: string, values: Partial<Container>): Container {
  return {
    id,
    size: 'twenty',
    kind: 'standard',
    weightKg: 10_000,
    departure: 'truck',
    departsInHours: 10,
    slot: { block: 0, bay: 0, row: 0, tier: 0 },
    blockedBy: 0,
    ...values,
  };
}

/** Two blocks with one row each. A: a 40-foot container and a stack of two. B is empty. */
const small: TerminalSnapshot = {
  simulated: true,
  layout: {
    name: 'Test',
    quayCranes: 1,
    blocks: ['A', 'B'].map((name) => ({ name, bays: 3, rows: 1, tiers: 2, reeferBays: 1 })),
  },
  containers: [
    container('FORTY', { size: 'forty' }),
    container('LOW', { slot: { block: 0, bay: 2, row: 0, tier: 0 } }),
    container('HIGH', { slot: { block: 0, bay: 2, row: 0, tier: 1 } }),
  ],
  freeSlots: [
    { block: 0, bay: 0, row: 0, tier: 1 },
    { block: 0, bay: 1, row: 0, tier: 1 },
    ...[0, 1, 2].map((bay) => ({ block: 1, bay, row: 0, tier: 0 })),
  ],
  capacityTeu: 12,
  usedTeu: 4,
};

const select = (id: string): Selection => ({ type: 'container', id });

describe('terminal data', () => {
  it('adds up to the totals of the core', () => {
    const fill = blockFill(demo);
    const mean = fill.reduce((sum, value) => sum + value, 0) / fill.length;
    expect(mean).toBeCloseTo(demo.usedTeu / demo.capacityTeu, 6);
  });

  it('marks blocked containers as urgent only shortly before departure', () => {
    expect(isUrgent(container('A', { blockedBy: 1, departsInHours: 12 }))).toBe(true);
    expect(isUrgent(container('A', { blockedBy: 1, departsInHours: 13 }))).toBe(false);
    expect(isUrgent(container('A', { blockedBy: 0, departsInHours: 1 }))).toBe(false);
  });

  it('names positions and knows where power is available', () => {
    expect(slotLabel(small, { block: 1, bay: 2, row: 0, tier: 1 })).toBe('B-03-1-2');
    expect(hasPower(small, { block: 0, bay: 2, row: 0, tier: 0 })).toBe(true);
    expect(hasPower(small, { block: 0, bay: 1, row: 0, tier: 0 })).toBe(false);
  });
});

describe('search', () => {
  it('ignores case, spaces and hyphens', () => {
    const id = demo.containers[0]?.id ?? '';
    const typed = `${id.slice(0, 4).toLowerCase()} ${id.slice(4, 10)}-${id.slice(10)}`;
    expect(searchContainers(demo, typed).map((item) => item.id)).toEqual([id]);
  });

  it('limits results and returns nothing for empty or unknown input', () => {
    expect(searchContainers(demo, 'KW')).toHaveLength(6);
    expect(searchContainers(demo, '  ')).toEqual([]);
    expect(searchContainers(demo, 'XXXX')).toEqual([]);
  });
});

describe('keyboard selection', () => {
  it('starts with the first container', () => {
    expect(moveSelection(small, null, 'up')).toEqual(select('FORTY'));
  });

  it('skips both bays of a 40-foot container', () => {
    expect(moveSelection(small, select('FORTY'), 'back')).toEqual(select('LOW'));
    expect(moveSelection(small, select('LOW'), 'forward')).toEqual(select('FORTY'));
  });

  it('moves up and down and stops at the ends', () => {
    expect(moveSelection(small, select('LOW'), 'up')).toEqual(select('HIGH'));
    expect(moveSelection(small, select('HIGH'), 'up')).toEqual(select('HIGH'));
    expect(moveSelection(small, select('LOW'), 'down')).toEqual(select('LOW'));
  });

  it('continues in the next block and lands on its free position', () => {
    const next = { type: 'free', slot: { block: 1, bay: 2, row: 0, tier: 0 } };
    expect(moveSelection(small, select('HIGH'), 'right')).toEqual(next);
    expect(moveSelection(small, select('LOW'), 'left')).toEqual(select('LOW'));
  });
});
