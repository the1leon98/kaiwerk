import fixture from '../fixtures/demo.json';
import type { ContainerInfo, DemoDay, Slot } from './model';

/** Saved output of the core, checked against it by crates/kaiwerk-core/tests/fixture.rs. */
export const demo = fixture as unknown as DemoDay;

function container(id: string, slot: Slot, values: Partial<ContainerInfo> = {}) {
  return {
    id,
    size: 'twenty' as const,
    kind: 'standard' as const,
    weightKg: 10_000,
    departure: 'truck' as const,
    departsInHours: 10,
    slot,
    blockedBy: 0,
    ...values,
  };
}

/** Two blocks with one row each. A: a 40-foot container and a stack of two. B is empty. */
export const small: DemoDay = {
  start: {
    simulated: true,
    layout: {
      name: 'Test',
      quayCranes: 1,
      blocks: ['A', 'B'].map((name) => ({
        name,
        kind: 'storage' as const,
        bays: 3,
        rows: 1,
        tiers: 2,
        reeferBays: 1,
      })),
    },
    geometry: {
      bay: 6.5,
      row: 2.8,
      tier: 2.6,
      yardStart: 10,
      yardEnd: 29.5,
      width: 40,
      blockCenters: [10, -10],
      waterside: 5,
      landside: 35,
      road: 40,
      quayHalf: 30,
      parking: [],
      turningBays: [],
      depot: [],
      gate: -25,
      lanesIn: [3],
      lanesOut: [-3],
      scanner: [20, 25],
      scannerLane: 30,
      resultBays: [],
      resultZ: 30,
      inspectionDoors: [],
      inspectionZ: 30,
      warehouse: [26, 30, 10, 20],
      warehouseDoors: [],
      warehouseDock: 22,
      railLane: 45,
      tracks: [],
      train: 0,
      wagon: 14,
    },
    containers: [
      container('FORTY', { block: 0, bay: 0, row: 0, tier: 0 }, { size: 'forty' }),
      container('LOW', { block: 0, bay: 2, row: 0, tier: 0 }, { departsInHours: 13 }),
      container('HIGH', { block: 0, bay: 2, row: 0, tier: 1 }, { departsInHours: 20 }),
    ],
    freeSlots: [],
    capacityTeu: 12,
    usedTeu: 4,
  },
  day: {
    duration: 7200,
    arrivals: [],
    ships: [],
    shipClasses: [],
    trains: [],
    stages: ['discharged', 'stored', 'cleared', 'released', 'pickedup', 'gateout'],
    cargo: [0, 1, 2].map(() => ({
      trade: 'import' as const,
      origin: 'ship' as const,
      check: 'none' as const,
      goods: 0,
      port: 0,
      steps: [
        [0, -9000],
        [1, -8000],
        [2, 600],
        [3, 1200],
        [4, null],
        [5, null],
      ],
    })),
    warehouse: {
      racks: { count: 0, first: 0, pitch: 8, start: 0, column: 1, columns: 0, levels: 1, level: 2 },
      lots: [],
      carries: [],
      forklifts: [],
    },
    moves: [
      {
        kind: 'rehandle',
        container: 2,
        from: { type: 'yard', slot: { block: 0, bay: 2, row: 0, tier: 1 } },
        to: { type: 'yard', slot: { block: 1, bay: 0, row: 0, tier: 0 } },
        keys: [
          [4000, 0, 0, 0, 0],
          [4010, 10, 0, 0, 0],
          [4030, 10, 20, 0, 1],
        ],
      },
    ],
    quayCranes: [],
    blockCranes: [],
    vehicles: [],
    trucks: [],
    tractors: [],
    railCranes: [],
  },
};
