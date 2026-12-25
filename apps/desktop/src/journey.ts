import { isAtWarehouse, type Stage } from './model';
import type { Playback } from './playback';

/** Parts of the port that the view can switch between. */
export const AREAS = [
  'overview',
  'quay',
  'yard',
  'customs',
  'warehouse',
  'depot',
  'rail',
  'gate',
  'top',
] as const;
export type Area = (typeof AREAS)[number];

export interface JourneyStep {
  stage: Stage;
  /** Time at which the step is or will be done. Null if that is after this day. */
  time: number | null;
  state: 'done' | 'current' | 'open';
}

/** All steps of a container. The first one that is not done yet is the current one. */
export function journeyOf(playback: Playback, container: number): JourneyStep[] {
  const { cargo, stages } = playback.demo.day;
  const surprise = isPickupUnknown(playback, container);
  let current = true;
  return (cargo[container]?.steps ?? []).flatMap(([index, time]): JourneyStep[] => {
    const stage = stages[index];
    if (!stage) return [];
    if (time !== null && time <= playback.time) return [{ stage, time, state: 'done' as const }];
    const state = current ? ('current' as const) : ('open' as const);
    current = false;
    const unknown = surprise && (stage === 'pickedup' || stage === 'gateout');
    return [{ stage, time: unknown ? null : time, state }];
  });
}

/** Nobody knows when a truck comes for an import container until it is on its way. */
function isPickupUnknown(playback: Playback, container: number): boolean {
  if ((playback.containers[container]?.typicalHours ?? null) === null) return false;
  const pickup = playback.demo.day.moves.find(
    ({ kind, container: own }) => kind === 'pickup' && own === container,
  );
  return pickup?.to.type !== 'truck' || playback.truckPose(pickup.to.truck) === null;
}

export function currentStage(playback: Playback, container: number): Stage | null {
  const steps = journeyOf(playback, container);
  return (steps.find((step) => step.state === 'current') ?? steps.at(-1))?.stage ?? null;
}

export type CustomsState = 'none' | 'open' | 'checking' | 'done';

/** Short answer to the question whether customs is finished with a container. */
export function customsState(playback: Playback, container: number): CustomsState {
  const steps = journeyOf(playback, container);
  const final = steps.find(({ stage }) => ['cleared', 'exportcleared', 'transit'].includes(stage));
  if (!final) return 'none';
  if (final.state === 'done') return 'done';
  const checks = steps.some(
    ({ stage, state }) => (stage === 'xray' || stage === 'inspected') && state === 'current',
  );
  return checks ? 'checking' : 'open';
}

/** Where a container is right now, or null outside the port. */
export function areaOf(playback: Playback, container: number): Area | 'road' | null {
  const pose = playback.pose(container);
  if (!pose) return null;
  const { geometry } = playback.demo.start;
  const place = playback.place(container);
  if (playback.moveOf(container) === null) {
    if (place.type === 'ship') return 'quay';
    if (place.type === 'train') return 'rail';
    if (place.type === 'yard') {
      const kind = playback.demo.start.layout.blocks[place.slot.block]?.kind;
      return kind === 'depot' ? 'depot' : 'yard';
    }
  }
  if (pose.z < geometry.waterside - 6) return 'quay';
  if (pose.x < Math.max(...geometry.lanesOut) + 10) return 'gate';
  if (isAtWarehouse(geometry, pose)) return 'warehouse';
  if (pose.z > geometry.behindRail - 25) return 'road';
  if (pose.z > geometry.railLane - 6) return 'rail';
  const customs = Math.min(...geometry.inspectionDoors) - 14;
  if (pose.z > geometry.scannerLane - 8 && pose.x > customs && pose.x < geometry.scanner[0] + 10) {
    return 'customs';
  }
  if (pose.z > geometry.landside + 6) return 'road';
  const depot = playback.demo.start.layout.blocks.findIndex(({ kind }) => kind === 'depot');
  const center = geometry.blockCenters[depot];
  return center !== undefined && Math.abs(pose.x - center) < 16 ? 'depot' : 'yard';
}

/** Pallets of a lot that stand in their racks. */
export function palletsInside(playback: Playback, lot: number): number {
  const { lots, carries } = playback.demo.day.warehouse;
  const info = lots[lot];
  if (!info) return 0;
  let count = info.container === null ? info.pallets : 0;
  for (const carry of carries) {
    if (carry.lot !== lot) continue;
    if (!carry.out && carry.drop <= playback.time) count += 1;
    if (carry.out && carry.pick <= playback.time) count -= 1;
  }
  return count;
}

export interface AreaFacts {
  waitingForCustoms: number;
  xray: number;
  inspection: number;
  checkedToday: number;
  pallets: number;
  palletSpace: number;
  unpacking: number;
  unpackedToday: number;
  gateIn: number;
  gateOut: number;
  railToday: number;
  depot: number;
}

/** Figures for the panel of an area. */
export function areaFacts(playback: Playback): AreaFacts {
  const { day, start } = playback.demo;
  const { time } = playback;
  const today = (value: number | null) => value !== null && value > 0 && value <= time;
  const facts: AreaFacts = {
    waitingForCustoms: 0,
    xray: 0,
    inspection: 0,
    checkedToday: 0,
    pallets: 0,
    palletSpace: 0,
    unpacking: 0,
    unpackedToday: 0,
    gateIn: 0,
    gateOut: 0,
    railToday: 0,
    depot: 0,
  };
  const index = (stage: Stage) => day.stages.indexOf(stage);
  const [xray, cleared, stored, unpacked, gateIn, gateOut, onTrain, railIn] = (
    ['xray', 'cleared', 'stored', 'unpacked', 'gatein', 'gateout', 'ontrain', 'railin'] as const
  ).map(index);
  day.cargo.forEach(({ steps, trade }, container) => {
    if (trade === 'through') return;
    const at = (stage: number | undefined) => steps.find((step) => step[0] === stage)?.[1] ?? null;
    if (today(at(xray))) facts.checkedToday += 1;
    if (today(at(unpacked))) facts.unpackedToday += 1;
    if (today(at(gateIn))) facts.gateIn += 1;
    if (today(at(gateOut))) facts.gateOut += 1;
    if (today(at(onTrain)) || today(at(railIn))) facts.railToday += 1;
    if (trade !== 'import') return;
    const [inYard, done] = [at(stored), at(cleared)];
    if (inYard !== null && inYard <= time && (done === null || done > time)) {
      facts.waitingForCustoms += 1;
    }
    const place = playback.place(container);
    if (place.type !== 'area' || playback.moveOf(container) !== null) return;
    if (isAtWarehouse(start.geometry, place.at)) facts.unpacking += 1;
    else if (start.geometry.inspectionDoors.includes(place.at.x)) facts.inspection += 1;
    else facts.xray += 1;
  });
  const { racks, lots, carries } = day.warehouse;
  facts.palletSpace = racks.count * 2 * racks.columns * racks.levels;
  facts.pallets = lots.reduce((sum, lot) => sum + (lot.container === null ? lot.pallets : 0), 0);
  for (const { out, pick, drop } of carries) {
    if (!out && drop <= time) facts.pallets += 1;
    if (out && pick <= time) facts.pallets -= 1;
  }
  const depot = start.layout.blocks.findIndex(({ kind }) => kind === 'depot');
  facts.depot = playback.containers.filter((_, container) => {
    const place = playback.place(container);
    return place.type === 'yard' && place.slot.block === depot;
  }).length;
  return facts;
}
