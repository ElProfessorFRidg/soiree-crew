import { GRID_SIDE } from "@crew/games";
import type { SceneFrame } from "../frame";
import { fitSize, textWidth } from "../metrics";

const GAP = 4;
const PAD = 9;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MinesLayout {
  /** The board with the name, on its two posts. */
  sign: Box;
  /** The panel of earth the tiles lie on. */
  field: Box;
  tile: { width: number; height: number; edge: number };
  /** Front of the soil under the tiles: the question, the risk. */
  cut: Box;
  /** Middle of the explosion, and its size. */
  blast: { x: number; y: number; k: number };
  /** Room for the shout, then for the broken sign under it. */
  shout: { x: number; y: number; width: number; largest: number };
  slip: { left: number; width: number };
  /** Text under a tablet or a phone held sideways grows with the drawing. */
  scale: number;
}

/** Sign on top, five by five blocks, front of the soil under them. Held sideways, the words stand on the right. */
export function minesLayout(frame: SceneFrame): MinesLayout {
  const { width, head, base, room, low, wide } = frame;
  const scale = Math.max(1, frame.scale);
  const sign = (low ? 62 : 98) * scale;
  const cut = (low ? 70 : 88) * scale;
  const across = wide ? width * 0.5 : width - 20;
  const most = (room - (wide ? PAD + 6 : sign + cut + 8)) / GRID_SIDE;
  // A block stays about as wide as it is tall, whatever the screen.
  const tileWidth = Math.min((across - 2 * PAD - (GRID_SIDE - 1) * GAP) / GRID_SIDE, (most - GAP) * 1.1);
  const pitch = Math.min(tileWidth * 1.12, most);
  const fieldWidth = GRID_SIDE * tileWidth + (GRID_SIDE - 1) * GAP + 2 * PAD;
  const fieldHeight = pitch * GRID_SIDE + PAD + 2;
  const x = wide ? 14 : (width - fieldWidth) / 2;
  const free = room - (wide ? 0 : sign + cut + 8) - pitch * GRID_SIDE;
  const y = wide ? head + 2 : head + sign + 4 + Math.max(0, free * 0.5);
  const field = { x, y, width: fieldWidth, height: fieldHeight };
  const tile = { width: tileWidth, height: pitch - GAP, edge: Math.max(8, (pitch - GAP) * 0.14) };
  if (wide) {
    const right = x + fieldWidth + 16;
    const rest = width - right - 16;
    return {
      sign: { x: right, y: head, width: rest, height: 54 },
      field,
      tile,
      cut: { x: right, y: base - 74, width: rest, height: 74 },
      blast: { x: x + fieldWidth / 2, y: y + fieldHeight * 0.55, k: Math.min(1, fieldHeight / 390) },
      shout: { x: right, y: head - 2, width: rest, largest: 78 },
      slip: { left: right, width: rest },
      scale: 0.8,
    };
  }
  const signWidth = Math.min(fieldWidth - 40, 560);
  const slip = Math.min(620, fieldWidth);
  return {
    sign: { x: (width - signWidth) / 2, y: y - sign - 3, width: signWidth, height: sign - (low ? 8 : 14 * scale) },
    field,
    tile,
    cut: { x, y: y + fieldHeight, width: fieldWidth, height: base - y - fieldHeight },
    blast: { x: width / 2, y: y + fieldHeight * (low ? 0.6 : 0.62), k: Math.min(scale, fieldHeight / 390) },
    shout: { x: 0, y: head - (low ? 2 : 0), width, largest: Math.min(146 * scale, (y - head + (low ? 26 : 22)) * 1.2) },
    slip: { left: (width - slip) / 2, width: slip },
    scale,
  };
}

export const tileAt = ({ field, tile }: MinesLayout, index: number): { x: number; y: number } => ({
  x: field.x + PAD + (index % GRID_SIDE) * (tile.width + GAP),
  y: field.y + PAD - 4 + Math.floor(index / GRID_SIDE) * (tile.height + GAP),
});

/** One board per person where the tiles were: as many columns as it takes for each to stay easy to hit. */
export function boardsIn({ x, y, width, height }: Box, count: number, tallest: number): { width: number; height: number; at: (i: number) => { x: number; y: number } } {
  const gap = 8;
  let columns = count > 6 ? 2 : 1;
  let tall = 0;
  for (; ; columns++) {
    const rows = Math.ceil(count / columns);
    tall = Math.min(tallest, (height - (rows - 1) * gap) / rows);
    if (tall >= 46 || columns >= Math.min(4, count)) break;
  }
  const rows = Math.ceil(count / columns);
  const wide = (width - (columns - 1) * gap) / columns;
  const top = y + (height - rows * tall - (rows - 1) * gap) / 2;
  return { width: wide, height: tall, at: (i) => ({ x: x + (i % columns) * (wide + gap), y: top + Math.floor(i / columns) * (tall + gap) }) };
}

export interface Wreckage {
  shout: { size: number; height: number };
  sign: Box;
}

/** The shout, and right under it the loser's own sign, crooked and split. */
export function wreckage(text: string, name: string, layout: MinesLayout, low: boolean): Wreckage {
  const { shout, scale } = layout;
  const size = fitSize(text, "numeral", shout.largest, shout.width - 60);
  const height = size * 0.86;
  const tall = (low ? 56 : 78) * scale;
  const width = Math.min(shout.width - 70, Math.max(190 * scale, textWidth(name, "numeral", (low ? 46 : 62) * scale) + 112 * scale));
  return { shout: { size, height }, sign: { x: shout.x + (shout.width - width) / 2 - 6, y: shout.y + height + (low ? -2 : 2), width, height: tall } };
}
