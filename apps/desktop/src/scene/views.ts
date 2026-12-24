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
  const { yardStart, yardEnd, road, gates, lanesIn, lanesOut, warehouse, train } = geometry;
  const { blockCenters, scanner, inspectionDoors, resultZ, tracks } = geometry;
  const yard = (yardStart + yardEnd) / 2;
  switch (area) {
    case 'overview':
      return [-40, 0, 300];
    case 'top':
      return [0, 0, 345];
    case 'quay':
      return [90, 0, 30];
    case 'yard':
      return [0, 0, yard];
    case 'customs':
      return [middle([scanner[0], ...inspectionDoors]), 0, resultZ - 8];
    case 'warehouse':
      return [middle(warehouse.slice(0, 2)) - 9, 0, middle(warehouse.slice(2))];
    case 'depot':
      return [Math.min(...blockCenters), 0, yard];
    case 'rail':
      return [train, 0, middle([road, ...tracks]) + 20];
    case 'gate':
      return [middle([...lanesIn, ...lanesOut]), 0, middle(gates)];
  }
}

/** Ground of an area with its own colour: from x, to x, from z, to z. */
export function areaGround(area: Area, geometry: Geometry): number[] | null {
  const { gates, lanesIn, lanesOut, warehouse, tracks, inspectionDoors, scannerLane } = geometry;
  const { behindHall, railLane } = geometry;
  const [left = 0, right = 0, front = 0] = warehouse;
  switch (area) {
    case 'customs':
      return [Math.min(...inspectionDoors) - 14, -134, scannerLane - 8, 518];
    case 'warehouse':
      return [left - 24, right + 8, front - 4, behindHall + 9];
    case 'rail':
      return [-128, 568, railLane - 5, (tracks.at(-1) ?? railLane) + 5];
    case 'gate':
      return [Math.min(...lanesIn) - 36, Math.max(...lanesOut) + 14, gates[1] - 42, gates[0] + 36];
    default:
      return null;
  }
}

const OFFSETS: Record<Area, [number, number, number]> = {
  overview: [-1090, 1060, -1260],
  quay: [-330, 235, -430],
  yard: [-390, 370, -490],
  customs: [-150, 175, -215],
  warehouse: [-105, 160, 200],
  depot: [-185, 175, -265],
  rail: [-330, 190, 240],
  gate: [-150, 125, 150],
  top: [0, 2330, -1],
};

export function areaView(area: Area, geometry: Geometry, aspect: number): View {
  return viewFrom(areaCenter(area, geometry), OFFSETS[area], aspect);
}
