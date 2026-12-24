import { describe, expect, it } from 'vitest';
import { sample } from './playback';
import { SITE, trackPoint, type Outline } from './site';
import { demo } from './testData';

const { geometry } = demo.start;

function isInside(outline: Outline, x: number, z: number): boolean {
  let inside = false;
  outline.forEach(([ax, az], index) => {
    const [bx, bz] = outline[(index + 1) % outline.length] ?? [ax, az];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  });
  return inside;
}

describe('railway', () => {
  it('has a way to the north for every track', () => {
    for (const z of geometry.tracks) {
      expect(trackPoint(z, 0)).toEqual({ x: 0, z, turn: 0 });
      const north = trackPoint(z, -1200);
      expect(north.x).toBeLessThan(-650);
      expect(north.z).toBeGreaterThan(1000);
    }
  });

  it('keeps the length of a train and never bends it sharply', () => {
    for (const z of geometry.tracks) {
      let before = trackPoint(z, 0);
      for (let x = -14; x > -1500; x -= 14) {
        const next = trackPoint(z, x);
        const distance = Math.hypot(next.x - before.x, next.z - before.z);
        expect(distance).toBeGreaterThan(13.4);
        expect(distance).toBeLessThan(14.2);
        expect(Math.abs(next.turn - before.turn)).toBeLessThan(0.2);
        before = next;
      }
    }
  });
});

it('lets no vehicle drive through a building or into the water', () => {
  const { trucks, tractors, vehicles, duration } = demo.day;
  // Many vehicles share the same ways, so every square metre is checked once.
  const visited = new Map<string, [number, number]>();
  for (const keys of [...trucks, ...tractors, ...vehicles]) {
    keys.forEach((key, index) => {
      const next = keys[index + 1];
      if (!next || key[0] >= duration) return;
      for (let time = key[0]; time < next[0]; time += 2) {
        const { x, z } = sample([key, next], time);
        visited.set(`${Math.round(x)} ${Math.round(z)}`, [x, z]);
      }
    });
  }
  expect(visited.size).toBeGreaterThan(1000);
  const buildings = SITE.buildings.filter(({ name }) => name !== 'railGate');
  const wrong = [...visited.values()].filter(
    ([x, z]) =>
      buildings.some(({ outline }) => isInside(outline, x, z)) ||
      !SITE.land.some(({ outline }) => isInside(outline, x, z)),
  );
  expect(wrong).toEqual([]);
});
