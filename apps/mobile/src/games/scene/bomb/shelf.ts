import { lerp } from "../shapes";
import { R } from "./geometry";

export interface ShelfItem {
  index: number;
  x: number;
  radius: number;
}
export interface Shelf {
  /** Where the bombs of this row stand. */
  y: number;
  items: ShelfItem[];
}

/** Height of a bomb with its collar, in radii, and the width it takes with some air. */
const TALL = 2.32;
const WIDE = 2.14;
const BETWEEN = 24;
const AIR = 0.08;

/** Keeps the order and cuts it into `parts` rows at most, the longest as short as possible. */
function split(widths: readonly number[], parts: number): number[][] {
  const fill = (limit: number): number[][] => {
    const rows: number[][] = [];
    let used = 0;
    widths.forEach((w, i) => {
      const row = rows[rows.length - 1];
      if (!row || used + w > limit) {
        rows.push([i]);
        used = w;
      } else {
        row.push(i);
        used += w;
      }
    });
    return rows;
  };
  let low = Math.max(...widths);
  let high = widths.reduce((sum, w) => sum + w, 0) + 0.001;
  for (let i = 0; i < 20; i++) {
    const limit = (low + high) / 2;
    if (fill(limit).length <= parts) high = limit;
    else low = limit;
  }
  return fill(high);
}

/** One bomb each, as big as what they took, in order, at the largest size that holds in the room. */
export function shelves(counts: readonly number[], width: number, top: number, height: number): Shelf[] {
  const most = Math.max(0, ...counts);
  const small = counts.length > 8 ? 0.66 : 0.52;
  const share = counts.map((n) => (most ? lerp(small, 1, n / most) : 0.8));
  const widthOf = (row: readonly number[]) => row.reduce((sum, i) => sum + WIDE * share[i]! + AIR, 0);
  const heightOf = (row: readonly number[]) => Math.max(...row.map((i) => share[i]!)) * TALL;
  // As many shelves as give the biggest bombs; on each number of shelves, the widest one as short as can be.
  let best: { rows: number[][]; unit: number } = { rows: [], unit: 0 };
  for (let shelfCount = 1; shelfCount <= counts.length; shelfCount++) {
    const rows = split(share.map((f) => WIDE * f + AIR), shelfCount);
    const across = (width - 24) / Math.max(...rows.map(widthOf));
    const down = (height - rows.length * BETWEEN) / rows.reduce((sum, row) => sum + heightOf(row), 0);
    const unit = Math.min(across, down, width * 0.36, 190);
    if (unit > best.unit) best = { rows, unit };
  }
  const { rows, unit: low } = best;
  const rowHeight = (row: readonly number[], unit: number) => heightOf(row) * unit;
  const total = rows.reduce((sum, row) => sum + rowHeight(row, low) + BETWEEN, 0);
  let y = top + Math.max(0, (height - total) / 2);
  return rows.map((row) => {
    y += rowHeight(row, low);
    const taken = row.reduce((sum, i) => sum + WIDE * share[i]! * low, 0);
    // On a tablet they stand together instead of at the two ends of the room.
    const gap = Math.min(low * 0.6, (width - taken) / (row.length + 1));
    let x = (width - taken - gap * (row.length - 1)) / 2;
    const shelf: Shelf = {
      y,
      items: row.map((index) => {
        const radius = share[index]! * low;
        const item = { index, x: x + (WIDE * radius) / 2, radius };
        x += WIDE * radius + gap;
        return item;
      }),
    };
    y += BETWEEN;
    return shelf;
  });
}

/** Box of a mini bomb around the point where it stands. */
export const miniBox = (radius: number) => ({ width: (368 * radius) / R, height: (410 * radius) / R });
