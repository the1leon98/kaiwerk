import { describe, expect, it } from 'vitest';
import planned from '../fixtures/planned.json';
import type { Day, Decision } from './model';
import { Playback } from './playback';
import { acceptsAll, LEAD, openSuggestions, perHundred, tallyOf } from './planning';
import { demo } from './testData';

const other = planned as unknown as Day;
const decide = (container: string | null, accept: boolean): Decision => ({
  from: 0,
  container,
  accept,
});

describe('suggestions', () => {
  it('can be decided until the plan needs them', () => {
    const playback = new Playback(demo);
    playback.advance(900);
    const open = openSuggestions(playback, []);
    expect(open.length).toBeGreaterThan(10);
    for (const { suggestion, leaves } of open) {
      expect(suggestion.at).toBeGreaterThan(900 + LEAD);
      expect(suggestion.simple.belowLeaves ?? Infinity).toBeLessThan(leaves);
    }
    const id = open[0]?.id ?? '';
    const left = openSuggestions(playback, [decide(null, true), decide(id, false)]);
    expect(left.map((item) => item.id)).toEqual(open.slice(1).map((item) => item.id));
  });

  it('are all accepted until the user changes that', () => {
    expect(acceptsAll([])).toBe(false);
    expect(acceptsAll([decide(null, true), decide('A', false)])).toBe(true);
    expect(acceptsAll([decide(null, true), decide(null, false)])).toBe(false);
  });
});

it('compares whole days', () => {
  const [without, mine] = [tallyOf(demo.day), tallyOf(other)];
  expect(without.extraMoves).toBeGreaterThan(50);
  expect(mine.inTheWay).toBeLessThan(without.inTheWay);
  expect(perHundred({ extraMoves: 5, fetched: 20, inTheWay: 0 })).toBe(25);
  expect(perHundred({ extraMoves: 0, fetched: 0, inTheWay: 0 })).toBe(0);
});

describe('another plan', () => {
  it('does not move anything at the time of the exchange', () => {
    const playback = new Playback(demo);
    playback.advance(870);
    const poses = () =>
      new Map(playback.containers.map(({ id }, index) => [id, playback.pose(index)]));
    const before = poses();
    const { extraMoves } = playback.summary();
    playback.replace(other);
    expect(playback.time).toBe(870);
    expect(playback.demo.day).toBe(other);
    expect(playback.summary().extraMoves).toBe(extraMoves);
    for (const [id, pose] of poses()) {
      if (before.has(id)) expect(pose, id).toEqual(before.get(id));
    }
  });

  it('keeps the selected container', () => {
    const playback = new Playback(demo);
    const index = playback.containers.length - 1;
    const id = playback.containers[index]?.id;
    const next = playback.replace(other)({ type: 'container', index });
    const found = next?.type === 'container' ? playback.containers[next.index]?.id : id;
    expect(found).toBe(id);
  });

  it('is waited for before time goes on', () => {
    const playback = new Playback(demo);
    playback.advance(100);
    playback.hold(700);
    playback.advance(1000);
    expect(playback.time).toBe(700);
    playback.replace(other);
    playback.advance(1000);
    expect(playback.time).toBe(1700);
  });
});
