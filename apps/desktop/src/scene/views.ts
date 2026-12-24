import * as THREE from 'three';
import type { Area } from '../journey';
import type { Geometry } from '../model';

export interface View {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

/** Looks at a point from a distance. Narrow windows need to step back further. */
export function viewFrom(
  target: [number, number, number],
  offset: [number, number, number],
  aspect: number,
): View {
  const point = new THREE.Vector3(...target);
  const step = new THREE.Vector3(...offset).multiplyScalar(Math.max(1, 1.6 / aspect));
  return { target: point, position: point.clone().add(step) };
}

const middle = (values: number[]) =>
  values.length === 0 ? 0 : (Math.min(...values) + Math.max(...values)) / 2;

/** Middle of an area on the ground. */
export function areaCenter(area: Area, geometry: Geometry): [number, number, number] {
  const { yardStart, yardEnd, road, gate, warehouse, blockCenters, train } = geometry;
  const yard = (yardStart + yardEnd) / 2;
  switch (area) {
    case 'overview':
      return [-105, 0, road / 2];
    case 'top':
      return [0, 0, road / 2];
    case 'quay':
      return [0, 0, 10];
    case 'yard':
      return [0, 0, yard];
    case 'customs':
      return [
        middle([geometry.scanner[0], ...geometry.inspectionDoors]) + 16,
        0,
        geometry.resultZ - 10,
      ];
    case 'warehouse':
      return [middle(warehouse.slice(0, 2)) - 9, 0, middle(warehouse.slice(2))];
    case 'depot':
      return [Math.min(...blockCenters), 0, yard];
    case 'rail':
      return [train, 0, road + 12];
    case 'gate':
      return [gate, 0, road];
  }
}

/** Ground of an area with its own colour: from x, to x, from z, to z. */
export function areaGround(area: Area, geometry: Geometry): number[] | null {
  const { gate, road, warehouse, scanner, tracks, inspectionDoors, inspectionZ } = geometry;
  const [left = 0, right = 0, front = 0] = warehouse;
  switch (area) {
    case 'customs':
      return [scanner[0] - 24, Math.max(...inspectionDoors) + 13, inspectionZ - 64, road - 24];
    case 'warehouse':
      return [left - 22, right + 6, front - 20, road - 24];
    case 'rail':
      return [-190, geometry.quayHalf + 30, road + 19, (tracks.at(-1) ?? road) + 8];
    case 'gate':
      return [gate - 58, gate + 42, road - 17, road + 38];
    default:
      return null;
  }
}

const OFFSETS: Record<Area, [number, number, number]> = {
  overview: [-950, 980, -1120],
  quay: [-330, 275, -500],
  yard: [-350, 330, -440],
  customs: [-125, 185, 290],
  warehouse: [-105, 160, 200],
  depot: [-165, 155, -235],
  rail: [-210, 145, 205],
  gate: [-125, 88, 150],
  top: [0, 1920, -1],
};

export function areaView(area: Area, geometry: Geometry, aspect: number): View {
  return viewFrom(areaCenter(area, geometry), OFFSETS[area], aspect);
}
