// Converts storage positions to metres. x runs along the quay, y up, z from the quay to the gate.
// x is mirrored, so block A and row 1 are on the left when looking from the quay to the yard.
import type { Slot, TerminalSnapshot } from '../model';

export const CONTAINER = { width: 2.44, height: 2.59, twenty: 6.06, forty: 12.19 } as const;
export const PITCH = { bay: 6.5, row: 2.8, tier: 2.64 } as const;
/** Free strip between the quay edge and the first bay. */
export const YARD_START = 52;
/** Space between two blocks for crane rails and paths. */
const BLOCK_GAP = 13;

type Layout = TerminalSnapshot['layout'];

export interface Point {
  x: number;
  y: number;
  z: number;
}

export function blockWidth(layout: Layout, index: number): number {
  return (layout.blocks[index]?.rows ?? 0) * PITCH.row;
}

/** Centre of a block on the x axis. All blocks together are centred around zero. */
export function blockCenterX(layout: Layout, index: number): number {
  const widths = layout.blocks.map((_, i) => blockWidth(layout, i) + BLOCK_GAP);
  const total = widths.reduce((sum, width) => sum + width, 0);
  const before = widths.slice(0, index).reduce((sum, width) => sum + width, 0);
  return total / 2 - before - (widths[index] ?? 0) / 2;
}

export function yardSize(layout: Layout): { width: number; depth: number } {
  const width = layout.blocks.reduce((sum, _, i) => sum + blockWidth(layout, i) + BLOCK_GAP, 0);
  const depth = Math.max(0, ...layout.blocks.map((block) => block.bays * PITCH.bay));
  return { width, depth };
}

/** Bottom centre of a position that is `bays` bays long. */
export function slotPoint(layout: Layout, slot: Slot, bays: number): Point {
  const rows = layout.blocks[slot.block]?.rows ?? 0;
  return {
    x: blockCenterX(layout, slot.block) - (slot.row - (rows - 1) / 2) * PITCH.row,
    y: slot.tier * PITCH.tier,
    z: YARD_START + (slot.bay + bays / 2) * PITCH.bay,
  };
}
