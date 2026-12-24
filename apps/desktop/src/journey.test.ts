import { expect, it } from 'vitest';
import { areaFacts, areaOf, currentStage, customsState, journeyOf, palletsInside } from './journey';
import { Playback } from './playback';
import { demo, small } from './testData';

it('shows which steps are done, which one is next and which are open', () => {
  const playback = new Playback(small);
  const states = () => journeyOf(playback, 0).map(({ state }) => state);
  expect(states()).toEqual(['done', 'done', 'current', 'open', 'open', 'open']);
  expect(currentStage(playback, 0)).toBe('cleared');
  expect(customsState(playback, 0)).toBe('open');
  playback.advance(600);
  expect(states()).toEqual(['done', 'done', 'done', 'current', 'open', 'open']);
  expect(customsState(playback, 0)).toBe('done');
});

it('tells when customs is checking a container', () => {
  const playback = new Playback(demo);
  const { cargo, stages, moves } = demo.day;
  const xray = stages.indexOf('xray');
  const move = moves.find(({ kind, to }) => kind === 'customs' && to.type === 'area');
  if (!move) throw new Error('The demo needs a customs check');
  const done = cargo[move.container]?.steps.find(([stage]) => stage === xray)?.[1] ?? 0;
  playback.advance(done - 1);
  expect(customsState(playback, move.container)).toBe('checking');
  expect(areaOf(playback, move.container)).toBe('customs');
});

it('gives every container of the day steps with the current one directly after the done ones', () => {
  const playback = new Playback(demo);
  playback.advance(3600);
  for (const index of playback.containers.keys()) {
    const states = journeyOf(playback, index).map(({ state }) => state);
    expect(states.length).toBeGreaterThan(0);
    expect(states.join(' ')).toMatch(/^(done ?)*(current ?)?(open ?)*$/);
  }
});

it('counts the pallets of all goods like the whole warehouse', () => {
  const playback = new Playback(demo);
  for (const seconds of [0, 1800, 5400]) {
    playback.advance(seconds);
    const { lots } = demo.day.warehouse;
    const sum = lots.reduce((total, _, lot) => total + palletsInside(playback, lot), 0);
    const facts = areaFacts(playback);
    expect(facts.pallets).toBe(sum);
    expect(facts.pallets).toBeLessThanOrEqual(facts.palletSpace);
  }
});
