import type { SceneFrame } from "../frame";
import { fitSize, textWidth, wrapText } from "../metrics";
import { clamp } from "../shapes";

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The car in its own units: 240 wide, standing on 0. */
export const CAR = { half: 124, tall: 170 } as const;

export interface TollLayout {
  /** Size of what stands beside the road, then of the car. */
  u: number;
  k: number;
  /** The road goes from the car to here. */
  far: { x: number; y: number };
  /** Bottom of the wheels. */
  ground: number;
  beam: Box;
  sign: { width: number; height: number; y: number; known: number; next: number };
  words: Box;
  /** Where a verdict is shouted. */
  shout: Box;
  /** The boom turns around this point; `length` in px, to the left. */
  boom: { x: number; y: number; length: number };
  booth: { x: number; y: number; height: number };
  /** The lamp hangs on the booth, under its sign. */
  lamp: number;
  /** Where the burst of a hit is, and how tall it may be: never over the words. */
  burst: { y: number; tall: number };
  /** Held sideways the left is a board of its own, up to here. */
  board: number;
  /** How far up the hit car goes, to leave the paper its room. */
  lifted: number;
  slip: { left: number; width: number; bottom: number; maxHeight: number };
}

const PAPER = { low: 84, usual: 100 } as const;

export function tollLayout(frame: SceneFrame): TollLayout {
  const { width, head, base, room, low, wide, height } = frame;
  const big = Math.max(1, frame.scale);
  const paper = low || wide ? PAPER.low : PAPER.usual;
  const beam = { x: 6, y: head + 4, width: width - 12, height: (wide ? 30 : low ? 34 : 40) * Math.min(1.5, big) };
  const signTop = beam.y + beam.height + (wide ? 6 : 10);
  // Held sideways the cards and the words are on the left, the road has the right half to itself.
  const left = wide ? width * 0.42 : 0;
  const tall = wide ? base - signTop - paper - 20 : Math.min(room * 0.285, 178 * big);
  const across = Math.min(((wide ? left : width) - 100 * (wide ? 0.6 : 1)) / 2, tall * 0.95);
  const middle = wide ? left / 2 + 8 : width / 2;
  const sign = { width: across, height: tall, y: signTop, known: middle - across - 9, next: middle + 9 };
  const words = wide
    ? { x: 24, y: signTop + tall + 8, width: left - 32, height: base - signTop - tall - 16 }
    : { x: 32, y: signTop + tall + (low ? 6 : 10), width: width - 64, height: (low ? 58 : 72) * Math.min(1.6, big) };
  const horizon = wide ? signTop + 34 : words.y + words.height + 2;
  const road = base - horizon;
  const roadWidth = width - left;
  const k = Math.min((roadWidth - 84) / 244, (road - (wide ? 8 : 26)) / 178, 1.32 * big);
  const u = wide ? 0.72 : low ? 0.9 : Math.min(1.5, big);
  const ground = base - 12;
  const boothY = ground - Math.min(118 * k, road * 0.55);
  const booth = { x: width - (low && !wide ? 75 : 80) * u, y: boothY, height: Math.max(36, (boothY - horizon) / u - 46) };
  const pivot = width - 104 * u;
  const pivotY = Math.max(horizon + 40 * u, boothY - 60 * u);
  const lifted = wide ? 0 : paper - 14 * k;
  const burst = ground - lifted - 98 * k;
  const slip = Math.min(620, wide ? left - 24 : width - 24);
  return {
    u,
    k,
    far: { x: left + roadWidth / 2, y: horizon },
    ground,
    beam,
    sign,
    words,
    shout: wide ? { x: left + 20, y: signTop, width: roadWidth - 40, height: 52 } : words,
    boom: { x: pivot, y: pivotY, length: pivot - left - 8 },
    booth,
    lamp: Math.max(pivotY, boothY - (booth.height - 20) * u),
    burst: { y: burst, tall: wide ? 0.8 : clamp((burst - words.y - words.height + 4) / (150 * k), 0.34, 0.8) },
    board: left,
    lifted,
    slip: { left: wide ? 12 : (width - slip) / 2, width: slip, bottom: height - base + 8, maxHeight: wide ? base - signTop - 20 : room * 0.5 },
  };
}

export interface Lines {
  size: number;
  lines: string[];
  pitch: number;
  /** Baseline of the first one, from the top of its box. */
  top: number;
}

/** A question on two lines at most, as big as its box allows. */
export function askLines(text: string, box: Box): Lines {
  const largest = Math.min(44, box.height * 0.46);
  const least = 17;
  let size = largest;
  let lines = wrapText(text, "title", size, box.width);
  while (size > least && (lines.length * size * 1.08 > box.height || lines.length > 2 || lines.some((l) => textWidth(l, "title", size) > box.width))) {
    size -= 1;
    lines = wrapText(text, "title", size, box.width);
  }
  size = Math.min(size, ...lines.map((l) => fitSize(l, "title", size, box.width)));
  const pitch = size * 1.08;
  return { size, lines, pitch, top: (box.height - lines.length * pitch) / 2 + size * 0.84 };
}
