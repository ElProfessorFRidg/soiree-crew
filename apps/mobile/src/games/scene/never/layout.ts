import type { SceneFrame } from "../frame";
import { fitSize, textWidth } from "../metrics";
import { sentence } from "../sentence";
import { clamp } from "../shapes";

/** From the edge of a hole to what is in it. */
const INSET = 5;
const FLAP = 9;
/** A target nobody misses. */
const TOUCH = 46;
/** Below that a name is no longer read across a table. */
const READABLE = 18;
/** The smallest the sentence gets. */
export const SMALLEST = 18;

export interface Cell {
  x: number;
  y: number;
  width: number;
  height: number;
  block: { width: number; height: number; name: number };
  /** Degrees a flap hangs by once its latch is off. */
  tilt: number;
}

export interface TrapLayout {
  poster: { x: number; y: number; width: number; height: number; band: number };
  /** The body of the machine, its bin included. */
  machine: { x: number; y: number; width: number; height: number };
  cells: Cell[];
  flap: number;
  /** Top of the bin's front, over the blocks that fall behind it. */
  lip: number;
  bin: number;
  slip: { left: number; width: number; bottom: number; maxHeight: number };
}

interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Names in `columns`, each as wide as its share. `free`: a long name takes room from the short ones beside it. */
function cellsIn(area: Area, names: readonly string[], columns: number, free: boolean, scale: number): Cell[] {
  const rows = Math.ceil(names.length / columns);
  const gap = rows > 4 ? 6 : 9;
  const height = (area.height - gap * (rows - 1)) / rows;
  const out: Cell[] = [];
  // A last row with one name less than the others is spread over the whole width too.
  for (let row = 0; row < rows; row++) {
    const inRow = names.slice(row * columns, (row + 1) * columns);
    const room = area.width - gap * (inRow.length - 1);
    const asked = inRow.map((name) => (free ? textWidth(name, "numeral", 30) + 40 : 1));
    const total = asked.reduce((sum, w) => sum + w, 0);
    let x = area.x;
    inRow.forEach((name, i) => {
      const width = (room * asked[i]!) / total;
      const low = clamp(height * 0.17, 5, 16);
      const tall = Math.min(104 * Math.max(1, scale), height - FLAP - low - 2);
      const block = { width: width - 2 * INSET - 4, height: tall, name: fitSize(name, "numeral", Math.min(tall * 0.74, 76 * Math.max(1, scale)), width - 2 * INSET - 4 - (width < 120 ? 16 : 30)) };
      const tilt = Math.min(9, (Math.asin(clamp((low + gap + height * 0.12) / width, 0, 1)) * 180) / Math.PI);
      out.push({ x, y: area.y + row * (height + gap), width, height, block, tilt });
      x += width + gap;
    });
  }
  return out;
}

/** Two by two, three by three: the first way in which everybody can be read and touched. */
export function doors(area: Area, names: readonly string[], scale: number, columns?: number): Cell[] {
  const count = names.length;
  const usual = columns ?? (count <= 3 ? 1 : count <= 8 ? 2 : 3);
  const ways = [
    [usual, false],
    [usual, true],
    [usual + 1, true],
    [usual + 2, true],
    [usual + 1, false],
  ] as const;
  let best: Cell[] = [];
  let score = -1;
  for (const [most, free] of ways) {
    const cells = cellsIn(area, names, Math.min(most, count), free, scale);
    const smallest = Math.min(...cells.map((c) => c.block.name));
    const pitch = cells[0]!.height + 6;
    if (smallest >= READABLE && pitch >= TOUCH) return cells;
    const worth = Math.min(smallest / READABLE, pitch / TOUCH);
    if (worth > score) [best, score] = [cells, worth];
  }
  return best;
}

export const bandOf = (height: number): number => clamp(height * 0.27, 38, 72);

/** `longest`: the longest sentence of the game, so that nothing moves from one card to the next. */
export function trapLayout(frame: SceneFrame, names: readonly string[], longest: string, drunk: boolean): TrapLayout {
  const { width, height, head, base, room, low, wide, scale } = frame;
  const top = head + 4;
  if (wide) {
    const half = Math.min(460, (width - 36) / 2);
    const left = (width - 2 * half - 12) / 2;
    const poster = { x: left, y: top, width: half, height: base - top - 10, band: 48 };
    const machine = { x: left + half + 12, y: top, width: half, height: base - top };
    const bin = 40;
    return {
      poster,
      machine,
      bin,
      lip: base - bin + 8,
      flap: FLAP,
      cells: doors({ x: machine.x + 12, y: machine.y + 10, width: half - 24, height: machine.height - bin - 14 }, names, 1),
      slip: { left, width: half, bottom: height - base + 12, maxHeight: room - 24 },
    };
  }
  const body = Math.min(width - 20, 760);
  const x = (width - body) / 2;
  const paper = body - 24;
  const rows = Math.ceil(names.length / (names.length <= 3 ? 1 : names.length <= 8 ? 2 : 3));
  const bin = (low || drunk ? 56 : 88) * Math.min(1.35, Math.max(1, scale));
  const read = sentence(longest, "title", paper - 36, 0, SMALLEST, SMALLEST);
  const need = read.height + SMALLEST * 1.3 + 38 + 26;
  const usual = (rows < 3 ? 228 : rows < 4 ? 206 : 176) * Math.max(low ? 0.86 : 1, scale);
  const spare = room - bin - 16 - rows * (TOUCH + 14);
  const tall = Math.max(need, Math.min(usual, spare));
  const machine = { x, y: top + tall - 12, width: body, height: base - top - tall + 12 };
  return {
    poster: { x: x + 12, y: top, width: paper, height: tall, band: bandOf(tall) },
    machine,
    bin,
    lip: base - bin + (low || drunk ? 10 : 18),
    flap: FLAP,
    cells: doors({ x: x + 12, y: top + tall + 8, width: body - 24, height: base - bin - top - tall - 12 }, names, scale),
    slip: { left: (width - Math.min(body, 620)) / 2, width: Math.min(body, 620), bottom: height - base + 12, maxHeight: base - top - tall - 20 },
  };
}
