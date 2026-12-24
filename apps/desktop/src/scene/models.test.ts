import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { demo } from '../testData';
import { customsCar, customsVan } from './cars';
import { stageHeights } from './forklift';
import { goodsShapes, shapeOf } from './goods';
import { halfWidth, shipHull } from './hull';

const { shipClasses } = demo.day;

function sizeOf(parts: THREE.BufferGeometry[]): THREE.Vector3 {
  const box = new THREE.Box3();
  for (const part of parts) {
    box.expandByObject(new THREE.Mesh(part));
  }
  return box.getSize(new THREE.Vector3());
}

describe('ships', () => {
  it.each(shipClasses)('carries every container of a $kind inside its hull', (ship) => {
    expect(ship.rows).toHaveLength(ship.bays.length);
    expect(ship.tiers).toHaveLength(ship.bays.length);
    ship.bays.forEach((z, bay) => {
      const cargo = ((ship.rows[bay] ?? 0) * 2.52) / 2;
      for (const end of [z - 6.1, z + 6.1]) {
        expect(cargo, `bay ${bay}`).toBeLessThanOrEqual(halfWidth(ship, end) + 0.3);
      }
    });
  });

  it('builds hulls of the real length and beam', () => {
    for (const ship of shipClasses) {
      const size = sizeOf(shipHull(ship, '#555555').sides);
      expect(Math.abs(size.z - ship.length)).toBeLessThan(ship.length * 0.03);
      expect(Math.abs(size.x - ship.beam)).toBeLessThan(1);
    }
  });
});

it('extends the mast of a forklift no further than the forks need', () => {
  expect(stageHeights(0)).toEqual([0, 0]);
  const [outer, inner] = stageHeights(7);
  expect(inner).toBeLessThan(7);
  expect(outer).toBe(inner / 2);
});

it('has a shape for every kind of goods', () => {
  const count = goodsShapes().length;
  for (let goods = 0; goods < 12; goods += 1) expect(shapeOf(goods)).toBeLessThan(count);
});

it('builds customs vehicles in their real size', () => {
  for (const [vehicle, longest] of [
    [customsVan(), 5.5],
    [customsCar(), 4.9],
  ] as const) {
    const { z } = sizeOf(vehicle.color);
    expect(z).toBeGreaterThan(4.4);
    expect(z).toBeLessThan(longest);
  }
});
