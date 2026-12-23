import { CAP, fitSize, textWidth, wrapText } from "../metrics";
import { clamp, f1, lerp, polyline, type Point } from "../shapes";
import { AXIS, MOUTH, R } from "./geometry";

export const HEADER = 44;
/** The line under the main button. */
export const DOCK_LINE = 44;

export interface SceneInput {
  width: number;
  height: number;
  top: number;
  bottom: number;
  /** Adaptive levels 2 and 3: a bigger button, no name grid. */
  drunk: boolean;
  /** Extreme: the dock lists everyone while the fuse burns. */
  freePass: boolean;
  players: number;
  prompt: string;
  /** Under the prompt: "one word each, no repeats". */
  rule: string;
}

export interface TagText {
  lines: string[];
  size: number;
  ruleLines: string[];
  ruleSize: number;
  padding: number;
  height: number;
}

export interface Rope {
  path: string;
  length: number;
  /** x0, y0, x1, y1, ... every 4 px, from the bomb to the free end. */
  points: number[];
  strands: string[];
  box: { x: number; y: number; w: number; h: number };
}

export interface NameGrid {
  columns: number;
  cell: number;
  gap: number;
  /** Cells as wide as their name asks, so that twelve letters stay readable beside three short names. */
  byName: boolean;
}

export interface BombLayout {
  width: number;
  height: number;
  headTop: number;
  /** Bottom of the header. */
  head: number;
  bottom: number;
  padding: number;
  button: number;
  /** Height of the dock with one button, and with the name grid. */
  dock: number;
  dockGrid: number;
  /** The scene ends here while the bomb stands; below, the dock. */
  base: number;
  /** The payoff always has the short dock. */
  boomBase: number;
  low: boolean;
  wide: boolean;
  scale: number;
  radius: number;
  k: number;
  cx: number;
  cy: number;
  floor: number;
  ropeY: number;
  tag: TagText & { x: number; y: number; width: number };
  mouth: Point;
  rope: Rope;
  grid: NameGrid;
}

const ROPE_STEP = 4;

function tagText(input: SceneInput, scale: number, width: number, dense: boolean): TagText {
  const padding = 17 * scale;
  const room = width - padding - 38 * scale;
  let size = 27 * scale;
  let lines = wrapText(input.prompt, "title", size, room);
  const most = dense ? 2 : 3;
  while (lines.length > most && size > (dense ? 17 : 20)) {
    size -= 0.5;
    lines = wrapText(input.prompt, "title", size, room);
  }
  // A word longer than the card (German) shrinks the type rather than leave the paper.
  const widest = Math.max(...lines.map((line) => textWidth(line, "title", 1)));
  size = Math.min(size, room / Math.max(0.01, widest));
  const ruleRoom = width - padding - 42 * scale;
  const ruleSize = clamp(fitSize(input.rule, "body", 16.5 * scale, ruleRoom), 14, Math.max(17, 14 * scale));
  const ruleLines = wrapText(input.rule, "body", ruleSize, ruleRoom + 4);
  const height = Math.max(108 * scale, 14 * scale + lines.length * size * 1.08 + 4 + ruleLines.length * ruleSize * 1.2 + 20 * scale);
  return { lines, size, ruleLines, ruleSize, padding, height };
}

/** The rope: from the collar out to the right, up, then along the top to the left edge. */
function ropePath(g: { width: number; mouth: Point; ropeY: number; k: number; scale: number; low: boolean; dense: boolean }): Rope {
  const [mx, my] = g.mouth;
  const v = (my - g.ropeY) / 1.05;
  const x = (u: number) => mx + u * (g.width - 30 - mx);
  const y = (n: number) => my - n * v;
  const left = 15 + 4 * g.scale;
  const across = g.dense ? [0.6, 0.95, 1.12, 1.12, 1.03, 1, 1.03, 1.1, 1.08] : [0.36, 0.7, 0.95, 0.93, 0.68, 0.46, 0.46, 0.68, 0.83];
  const up = [0.17, 0.21, 0.31, 0.44, 0.54, 0.64, 0.75, 0.84, 0.93];
  const control: Point[] = [
    [mx, my + 4],
    [mx + AXIS[0] * 14 * g.k, my + AXIS[1] * 14 * g.k],
    ...across.map((u, i): Point => [x(u), y(up[i]!)]),
    [x(0.66), y(1.02)],
    [x(0.3), y(1.05)],
    ...([[0.84, 1.04], [0.68, 0.99], [0.52, 1.01], [0.36, 1.04]] as const).map(([u, n]): Point => [lerp(left, mx, u), y(n)]),
    [left + 58 * g.scale, y(1.02)],
    [left + 38 * g.scale, g.ropeY + 3],
    [left + 21 * g.scale, g.ropeY + 2],
  ];
  const at = (i: number) => control[clamp(i, 0, control.length - 1)]!;
  const raw: Point[] = [];
  for (let i = 0; i < control.length - 1; i++) {
    const [a, b, d, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let t = 0; t < 16; t++) {
      const u = t / 16;
      const curve = (k: 0 | 1) =>
        0.5 * (2 * b[k] + (d[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * d[k] - e[k]) * u * u + (3 * b[k] - a[k] - 3 * d[k] + e[k]) * u * u * u);
      raw.push([curve(0), curve(1)]);
    }
  }
  raw.push(control[control.length - 1]!);
  // One point every 4 px, so that "how much is left" is an index.
  const points: Point[] = [raw[0]!];
  let carried = 0;
  for (let i = 1; i < raw.length; i++) {
    let a = raw[i - 1]!;
    const b = raw[i]!;
    let length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (carried + length >= ROPE_STEP) {
      const k = (ROPE_STEP - carried) / length;
      a = [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
      points.push(a);
      length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      carried = 0;
    }
    carried += length;
  }
  const total = (points.length - 1) * ROPE_STEP;
  const strands: string[] = [];
  for (let s = 8; s < total - 3; s += 7) {
    const i = Math.floor(s / ROPE_STEP);
    const p = points[i]!;
    const n = points[Math.min(i + 1, points.length - 1)]!;
    const tx = (n[0] - p[0]) / ROPE_STEP;
    const ty = (n[1] - p[1]) / ROPE_STEP;
    strands.push(`M${f1(p[0] - ty * 4 + tx * 3.4)} ${f1(p[1] + tx * 4 + ty * 3.4)}L${f1(p[0] + ty * 4 - tx * 3.4)} ${f1(p[1] - tx * 4 - ty * 3.4)}`);
  }
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const bx = Math.floor(Math.min(...xs) - 14);
  const by = Math.floor(Math.min(...ys) - 14);
  return {
    path: polyline(points),
    length: total,
    points: points.flatMap((p) => [p[0], p[1]]),
    strands,
    box: { x: bx, y: by, w: Math.ceil(Math.max(...xs) + 14) - bx, h: Math.ceil(Math.max(...ys) + 20) - by },
  };
}

/** The point `left` px along what remains of the rope. */
export function ropeTip(points: readonly number[], left: number): { x: number; y: number } {
  "worklet";
  const last = points.length / 2 - 1;
  const at = Math.max(0, Math.min(last - 0.001, left / 4));
  const i = Math.floor(at);
  const k = at - i;
  const x = points[i * 2] ?? 0;
  const y = points[i * 2 + 1] ?? 0;
  return { x: x + ((points[i * 2 + 2] ?? x) - x) * k, y: y + ((points[i * 2 + 3] ?? y) - y) * k };
}

/** Everything that depends on the size of the screen, the card and the number of people. */
export function bombLayout(input: SceneInput): BombLayout {
  const { width, height, drunk, freePass, players } = input;
  const low = height < 700;
  // A phone held sideways: the card beside the bomb, never above it.
  const wide = height < 520 && width > height;
  const headTop = Math.max(input.top, low ? 0 : 8);
  const head = headTop + HEADER;
  const padding = low ? 12 : 16;
  const bottom = Math.max(input.bottom, low ? 2 : 8);
  const button = wide ? 56 : drunk ? 96 : 64;
  const dock = wide ? padding + button + 10 + bottom : padding + button + 4 + DOCK_LINE + bottom;
  const dense = freePass && low && players >= 10;
  const byName = dense || players === 7 || players === 8 || players > 12;
  const columns = wide ? Math.min(8, players) : byName ? 4 : players <= 3 ? players : players === 4 ? 2 : 3;
  const rows = Math.ceil(players / columns);
  const cell = rows > 2 || wide ? (low ? 44 : 50) : low ? 54 : 64;
  const gap = dense ? 8 : 10;
  const dockGrid = freePass ? 14 + 22 + gap + rows * cell + (rows - 1) * gap + 4 + (dense ? 10 : 16) + bottom : dock;
  const base = height - Math.max(dock, dockGrid);
  const sceneHeight = base - head;
  const roomy = width >= 600 && !wide;
  const scale = clamp(roomy ? Math.min(sceneHeight / 579, width / 348) : sceneHeight / 579, 0.82, roomy ? 1.9 : 1.12);
  const tagWidth = wide ? width * 0.42 : dense ? width * 0.8 : Math.min(268 * Math.max(scale, 0.95), width * 0.68);
  const text = tagText(input, scale, tagWidth, dense);
  // On a short screen the card tucks behind the shell.
  const room = clamp((scale - 0.82) / 0.18);
  const reach = lerp(25, 30, room);
  const air = 19 * scale + 6 * room;
  const need = wide ? 46 : reach + 1 + air + text.height + lerp(7, 46, room);
  const radius = Math.max(56, Math.min((width - 46) / 2, (sceneHeight - 8 - need) / 2));
  const k = radius / R;
  const slack = Math.max(0, sceneHeight - 8 - need - 2 * radius);
  const cx = wide ? width * 0.7 : width / 2;
  const cy = base - 8 - radius;
  const ropeY = head + (wide ? 12 : reach) + slack * 0.3;
  const mouth: Point = [cx + MOUTH[0] * k, cy + MOUTH[1] * k];
  return {
    width,
    height,
    headTop,
    head,
    bottom,
    padding,
    button,
    dock,
    dockGrid,
    base,
    boomBase: height - dock,
    low,
    wide,
    scale,
    radius,
    k,
    cx,
    cy,
    floor: base - 86 * Math.min(scale, 1.12),
    ropeY,
    tag: { ...text, width: tagWidth, x: dense ? width * 0.045 : width * 0.098, y: head + (wide ? 12 : reach) + 1 + air + slack * 0.5 },
    mouth,
    rope: ropePath({ width, mouth, ropeY, k, scale, low, dense }),
    grid: { columns, cell, gap, byName },
  };
}

export interface BoomLayout {
  shout: { size: number; baseline: number };
  name: { size: number; baseline: number };
  /** Centre and scale of the bowl; null when a short screen has no room for it. */
  bowl: { x: number; y: number; k: number } | null;
  /** None when it would cover the name. */
  neck: { x: number; y: number; k: number } | null;
}

/** The payoff: two words on top, the slip above the dock, the wreck in the room between them. */
export function boomLayout(g: BombLayout, input: { shout: string; name: string; slipHeight: number; several: boolean }): BoomLayout {
  const room = g.boomBase - g.head;
  const slipTop = g.boomBase - 14 - input.slipHeight;
  // Two rows of payers take height: the words give some back, down to two thirds.
  const air = clamp((room - 14 - input.slipHeight - room * 0.045 - 128) / (room * 0.31 * 0.72 + 20 * g.scale + room * 0.31 * 0.62 * 0.72), 0.66, 1);
  const shout = Math.min(fitSize(input.shout, "numeral", 178 * g.scale, g.width - 52), room * 0.31) * (input.several ? air : 1);
  const name = fitSize(input.name, "numeral", Math.min(shout * 0.62, 84 * g.scale), g.width - 64);
  const top = g.head + room * (room < 480 || input.several ? 0.045 : 0.075);
  const first = top + shout * CAP.numeral;
  const second = first + (g.wide ? 12 : 20 * g.scale) + name * CAP.numeral;
  const left = slipTop + 8 - second - 10;
  const radius = Math.max(40, Math.min(g.width * 0.3, 190, (left - 4) / 1.72));
  const k = radius / R;
  const neck = Math.max(k, 0.5) * 1.02;
  // On a tablet the slip does not reach the edges: the wreck stays with it.
  const margin = Math.max(0, (g.width - 660) / 2);
  // The loose collar is 150 units tall from its foot: it leaves when it would sit on the end of the name.
  const neckX = g.width - margin - (input.several ? 30 : 24) - 62 * neck;
  const neckY = slipTop + (input.several ? 2 : 30);
  const covered = neckY - 150 * neck < second + 6 && (g.width + textWidth(input.name, "numeral", name)) / 2 > neckX - 62 * neck - 6;
  return {
    shout: { size: shout, baseline: first },
    name: { size: name, baseline: second },
    bowl: left < 78 ? null : { x: margin + Math.min(g.width * 0.4, 16 + radius + g.width * 0.07), y: slipTop + 7 - radius, k },
    neck: covered ? null : { x: neckX, y: neckY, k: neck },
  };
}
