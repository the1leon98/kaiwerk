import { expect, it } from 'vitest';
import fixture from '../../fixtures/demo.json';
import { baysOf, type TerminalSnapshot } from '../model';
import { blockCenterX, CONTAINER, slotPoint, YARD_START } from './positions';

const demo = fixture as TerminalSnapshot;
const { layout } = demo;

it('centres the blocks and puts block A on the left as seen from the quay', () => {
  const last = layout.blocks.length - 1;
  expect(blockCenterX(layout, 0)).toBeCloseTo(-blockCenterX(layout, last));
  expect(blockCenterX(layout, 0)).toBeGreaterThan(blockCenterX(layout, 1));
});

it('starts the first bay at the front edge of the yard', () => {
  const slot = { block: 0, bay: 0, row: 0, tier: 0 };
  expect(slotPoint(layout, slot, 1).z).toBeCloseTo(YARD_START + 3.25);
  expect(slotPoint(layout, slot, 2).z).toBeCloseTo(YARD_START + 6.5);
  expect(slotPoint(layout, slot, 1).y).toBe(0);
});

it('never draws two containers into each other', () => {
  const block = demo.containers
    .filter((container) => container.slot.block === 0)
    .map((container) => ({
      point: slotPoint(layout, container.slot, baysOf(container)),
      length: CONTAINER[container.size],
    }));
  for (const [index, a] of block.entries()) {
    for (const b of block.slice(index + 1)) {
      const apart =
        Math.abs(a.point.x - b.point.x) >= CONTAINER.width ||
        Math.abs(a.point.y - b.point.y) >= CONTAINER.height ||
        Math.abs(a.point.z - b.point.z) >= (a.length + b.length) / 2;
      if (!apart) expect.fail('two containers overlap');
    }
  }
});
