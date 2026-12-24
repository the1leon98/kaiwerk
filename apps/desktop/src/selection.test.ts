import { describe, expect, it } from 'vitest';
import type { Selection } from './model';
import { Playback } from './playback';
import { moveSelection, searchContainers } from './selection';
import { demo, small } from './testData';

const [FORTY, LOW, HIGH] = [0, 1, 2].map((index): Selection => ({ type: 'container', index })) as [
  Selection,
  Selection,
  Selection,
];

describe('search', () => {
  const playback = new Playback(demo);

  it('ignores case, spaces and hyphens', () => {
    const id = demo.start.containers[0]?.id ?? '';
    const typed = `${id.slice(0, 4).toLowerCase()} ${id.slice(4, 10)}-${id.slice(10)}`;
    expect(searchContainers(playback, typed)).toEqual([0]);
  });

  it('limits results and returns nothing for empty or unknown input', () => {
    expect(searchContainers(playback, 'KW')).toHaveLength(6);
    expect(searchContainers(playback, '  ')).toEqual([]);
    expect(searchContainers(playback, 'XXXX')).toEqual([]);
  });

  it('does not offer containers that are not in the terminal yet', () => {
    const index = demo.day.arrivals.findIndex(({ from }) => from.type === 'truck');
    const id = demo.day.arrivals[index]?.id ?? '';
    expect(searchContainers(playback, id)).toEqual([]);
    const later = new Playback(demo);
    const container = demo.start.containers.length + index;
    const move = demo.day.moves.find((item) => item.container === container);
    later.advance((move?.keys[0]?.[0] ?? 0) + 1);
    expect(searchContainers(later, id)).toEqual([container]);
  });
});

describe('keyboard selection', () => {
  const playback = new Playback(small);
  const move = (selection: Selection | null, direction: Parameters<typeof moveSelection>[2]) =>
    moveSelection(playback, selection, direction);

  it('starts with the first container', () => {
    expect(move(null, 'up')).toEqual(FORTY);
  });

  it('skips both bays of a 40-foot container', () => {
    expect(move(FORTY, 'back')).toEqual(LOW);
    expect(move(LOW, 'forward')).toEqual(FORTY);
  });

  it('moves up and down and stops at the ends', () => {
    expect(move(LOW, 'up')).toEqual(HIGH);
    expect(move(HIGH, 'up')).toEqual(HIGH);
    expect(move(LOW, 'down')).toEqual(LOW);
  });

  it('continues in the next block and lands on its free position', () => {
    const next = { type: 'free', slot: { block: 1, bay: 2, row: 0, tier: 0 } };
    expect(move(HIGH, 'right')).toEqual(next);
    expect(move(LOW, 'left')).toEqual(LOW);
  });
});
