import { baysOf, sameSlot, type Selection, type Slot } from './model';
import type { Playback } from './playback';

/** Finds containers in the terminal by part of their number, ignoring case, spaces and hyphens. */
export function searchContainers(playback: Playback, input: string, limit = 6): number[] {
  const text = input.replace(/[\s-]/g, '').toUpperCase();
  if (text === '') return [];
  const matches: number[] = [];
  for (const [index, container] of playback.containers.entries()) {
    if (container.id.includes(text) && playback.pose(index)) matches.push(index);
    if (matches.length === limit) break;
  }
  return matches;
}

export type Direction = 'left' | 'right' | 'forward' | 'back' | 'up' | 'down';

/**
 * Moves the selection to the next container or free position in the yard. Moving sideways
 * keeps the height if possible and otherwise takes the top of the next stack.
 */
export function moveSelection(
  playback: Playback,
  selection: Selection | null,
  direction: Direction,
): Selection | null {
  const { blocks } = playback.demo.start.layout;
  const current = selection && spanOf(playback, selection);
  // Without a selection in the yard, start at the front of the first block.
  if (!current) return at(playback, { block: 0, bay: 0, row: 0, tier: 0 }) ?? selection;
  const block = blocks[current.slot.block];
  if (!block) return selection;

  let { block: blockIndex, bay, row, tier } = current.slot;
  if (direction === 'up') tier += 1;
  if (direction === 'down') tier -= 1;
  if (direction === 'forward') bay -= 1;
  if (direction === 'back') bay += current.bays;
  if (direction === 'left') row -= 1;
  if (direction === 'right') row += 1;
  if (row < 0) {
    blockIndex -= 1;
    row = (blocks[blockIndex]?.rows ?? 0) - 1;
  } else if (row >= block.rows) {
    blockIndex += 1;
    row = 0;
  }

  const vertical = direction === 'up' || direction === 'down';
  for (let height = tier; height >= 0; height -= 1) {
    const found = at(playback, { block: blockIndex, bay, row, tier: height });
    if (found) return found;
    if (vertical) break;
  }
  return selection;
}

function spanOf(playback: Playback, selection: Selection): { slot: Slot; bays: number } | null {
  if (selection.type === 'lot') return null;
  if (selection.type === 'free') return { slot: selection.slot, bays: 1 };
  const info = playback.containers[selection.index];
  const slot = yardSlot(playback, selection.index);
  return info && slot ? { slot, bays: baysOf(info) } : null;
}

/** Position of a container that stands in the yard. */
export function yardSlot(playback: Playback, container: number): Slot | null {
  const place = playback.place(container);
  return place.type === 'yard' && playback.moveOf(container) === null ? place.slot : null;
}

function at(playback: Playback, slot: Slot): Selection | null {
  const index = playback.containers.findIndex((info, container) => {
    const own = yardSlot(playback, container);
    return (
      own !== null &&
      own.block === slot.block &&
      own.row === slot.row &&
      own.tier === slot.tier &&
      slot.bay >= own.bay &&
      slot.bay < own.bay + baysOf(info)
    );
  });
  if (index >= 0) return { type: 'container', index };
  const free = playback.yard().freeSlots.find((item) => sameSlot(item, slot));
  return free ? { type: 'free', slot: free } : null;
}
