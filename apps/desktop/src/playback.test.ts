import { describe, expect, it } from 'vitest';
import type { Key } from './model';
import { endOf, jointAngle, Playback, sample, startOf, Wheels } from './playback';
import { demo, small } from './testData';

function tail([, x, y, z, heading]: Key): [number, number, number, number] {
  return [x, y, z, heading];
}

describe('path', () => {
  const keys = small.day.moves[0]?.keys ?? [];

  it('stays at its ends and moves evenly between key frames', () => {
    expect(sample(keys, 0)).toEqual({ x: 0, y: 0, z: 0, heading: 0 });
    expect(sample(keys, 4005).x).toBe(5);
    expect(sample(keys, 4020)).toEqual({ x: 10, y: 10, z: 0, heading: 0.5 });
    expect(sample(keys, 9999)).toEqual({ x: 10, y: 20, z: 0, heading: 1 });
  });

  // A quarter of a circle with a radius of 10 m, from heading 0 to a quarter turn.
  const curve: Key[] = [
    [0, 0, 0, 0, 0],
    [10, 10, 0, 10, Math.PI / 2],
  ];

  it('rolls the wheels backwards when a vehicle backs', () => {
    const forth = new Wheels(curve);
    expect(forth.distance(10)).toBeCloseTo((Math.PI / 2) * 10);
    expect(forth.curve(5)).toBeCloseTo(0.1);
    const back = new Wheels([...curve].reverse().map((key, i): Key => [i * 10, ...tail(key)]));
    expect(back.distance(10)).toBeCloseTo((-Math.PI / 2) * 10);
    expect(back.curve(5)).toBeCloseTo(0.1);
  });

  it('drives along a circle when the heading changes', () => {
    for (let time = 0; time <= 10; time += 1) {
      const { x, z, heading } = sample(curve, time);
      expect(Math.hypot(x - 10, z)).toBeCloseTo(10);
      expect(heading).toBeCloseTo((time / 10) * (Math.PI / 2));
    }
  });

  it('turns the tractor only in a curve', () => {
    const straight: Key[] = [
      [0, 0, 0, 0, 0],
      [10, 0, 0, 50, 0],
    ];
    expect(jointAngle(straight, 5)).toBeCloseTo(0);
    expect(jointAngle(curve, 5)).toBeGreaterThan(0.3);
    const mirrored = curve.map(([t, x, y, z, h]): Key => [t, -x, y, z, -h]);
    expect(jointAngle(mirrored, 5)).toBeCloseTo(-jointAngle(curve, 5));
  });
});

describe('playback', () => {
  it('starts with exactly the yard of the core', () => {
    const { yard } = new Playback(demo).summary();
    const { start } = demo;
    expect(yard.containers).toBe(start.containers.length);
    expect(yard.usedTeu).toBe(start.usedTeu);
    expect(yard.freeSlots).toEqual(start.freeSlots);
    start.containers.forEach((container, index) => {
      expect(yard.blockedBy.get(index) ?? 0).toBe(container.blockedBy);
    });
  });

  it('takes a container out of the yard while it moves and puts it down at the target', () => {
    const playback = new Playback(small);
    expect(playback.yard().containers).toBe(3);
    expect(playback.advance(4005)).toEqual([2]);
    expect(playback.active).toEqual([0]);
    expect(playback.moveOf(2)).toBe(0);
    expect(playback.yard().containers).toBe(2);
    expect(playback.pose(2)?.x).toBe(5);

    expect(playback.advance(1000)).toEqual([2]);
    expect(playback.active).toEqual([]);
    expect(playback.place(2)).toEqual(small.day.moves[0]?.to);
    expect(playback.summary().extraMoves).toBe(1);
    expect(playback.yard().containers).toBe(3);
  });

  it('gives the same result in one jump and in many small steps', () => {
    const jump = new Playback(demo);
    jump.advance(5000);
    const steps = new Playback(demo);
    for (let i = 0; i < 500; i += 1) steps.advance(10);
    expect(steps.summary()).toEqual(jump.summary());
  });

  it('moves every container without a jump at the start and at the end', () => {
    for (const move of demo.day.moves) {
      // Planned moves after the end of the day are never played.
      if (startOf(move.keys) > demo.day.duration) continue;
      const playback = new Playback(demo);
      playback.advance(startOf(move.keys) - 0.01);
      const from = playback.pose(move.container);
      const start = sample(move.keys, startOf(move.keys));
      if (move.from.type !== 'truck') {
        expect(Math.hypot((from?.x ?? 0) - start.x, (from?.z ?? 0) - start.z)).toBeLessThan(0.3);
      }
      if (endOf(move.keys) > demo.day.duration || move.to.type === 'truck') continue;
      playback.advance(endOf(move.keys) - playback.time);
      const rest = playback.pose(move.container);
      const end = sample(move.keys, endOf(move.keys));
      expect(Math.hypot((rest?.x ?? 0) - end.x, (rest?.z ?? 0) - end.z)).toBeLessThan(0.3);
    }
  });

  it('shows a ship arriving and then at work', () => {
    const playback = new Playback(demo);
    const index = demo.day.ships.findIndex((ship) => ship.arrives > 0);
    const ship = demo.day.ships[index];
    if (!ship) throw new Error('The demo needs an arriving ship');
    expect(playback.shipStatus(index)).toBeNull();
    playback.advance(ship.arrives + 1);
    expect(playback.shipStatus(index)).toBe('arriving');
    playback.advance(ship.berthed - playback.time);
    expect(playback.shipStatus(index)).toBe('working');
  });

  it('stops at the end and can start again', () => {
    const playback = new Playback(demo);
    const start = playback.summary();
    playback.advance(1e6);
    expect(playback.finished).toBe(true);
    expect(playback.time).toBe(demo.day.duration);
    playback.restart();
    expect(playback.summary()).toEqual(start);
  });

  it('marks covered containers as urgent only shortly before departure', () => {
    const playback = new Playback(small);
    expect(playback.yard().blockedBy.get(1)).toBe(1);
    expect(playback.isUrgent(1)).toBe(false);
    playback.advance(3600);
    expect(playback.isUrgent(1)).toBe(true);
    expect(playback.isUrgent(2)).toBe(false);
  });
});
