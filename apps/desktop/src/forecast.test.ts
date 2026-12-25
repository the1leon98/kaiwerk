import { describe, expect, it } from 'vitest';
import { hoursLeft, reasonsOf } from './forecast';
import { journeyOf } from './journey';
import { Playback } from './playback';
import { demo } from './testData';

const { model } = demo.knowledge;

describe('forecast', () => {
  it('gets later the more containers have to be fetched', () => {
    const shares = [0.1, 0.5, 0.9].map((share) => hoursLeft(model, 100, 0, share));
    expect(shares).toEqual([...shares].sort((a, b) => a - b));
    expect(shares[1]).toBeGreaterThan(80);
    expect(shares[1]).toBeLessThan(110);
  });

  it('moves back while a container waits and expects very late ones within a day', () => {
    const total = [0, 60, 120].map((waited) => waited + hoursLeft(model, 100, waited, 0.5));
    expect(total[1]).toBeGreaterThan(total[0] ?? 0);
    expect(total[2]).toBeGreaterThan(total[1] ?? 0);
    expect(hoursLeft(model, 100, 1000, 0.5)).toBe(12);
  });

  it('is the same as in the core', () => {
    const playback = new Playback(demo);
    let known = 0;
    demo.start.containers.forEach((info, index) => {
      expect(playback.leaves(index), info.id).toBe(info.departsInHours);
      if (info.typicalHours !== null) known += 1;
    });
    expect(known).toBeGreaterThan(500);
  });

  it('names the strongest reason first', () => {
    const index = demo.start.containers.findIndex(({ typicalHours }) => typicalHours !== null);
    const [info, cargo] = [demo.start.containers[index], demo.day.cargo[index]];
    if (!info || !cargo) throw new Error('The demo needs a container with a forecast');
    const reasons = reasonsOf(model, info, cargo).map(({ change }) => Math.abs(change));
    expect(reasons).toEqual([...reasons].sort((a, b) => b - a));
  });
});

it('does not tell when a truck comes before it is on its way', () => {
  const playback = new Playback(demo);
  const move = demo.day.moves.find(
    ({ kind, container }) =>
      kind === 'pickup' && playback.containers[container]?.typicalHours !== null,
  );
  if (move?.to.type !== 'truck') throw new Error('The demo needs a pickup');
  const { container, to } = move;
  const pickup = () =>
    journeyOf(playback, container).find(({ stage }) => stage === 'pickedup')?.time ?? null;
  const enters = demo.day.trucks[to.truck]?.[0]?.[0] ?? 0;
  playback.advance(enters - 5);
  expect(pickup()).toBeNull();
  playback.advance(10);
  expect(pickup()).toBeGreaterThan(enters);
});
