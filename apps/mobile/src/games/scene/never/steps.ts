import type { Key } from "../keys";
import type { Cell } from "./layout";

/** ms: the latches let go, everybody lands together, the paper falls on the bin. */
const LET_GO = 110;
const FALL = 370;
export const DROP = { land: LET_GO + FALL, slip: LET_GO + FALL + 110, dock: LET_GO + FALL + 280, lock: 1_000, length: LET_GO + FALL + 330 } as const;
/** The names come back in their places. */
export const BACK = 320;

/** The machine takes the blow twice: when the flaps bang, and when the names hit the bottom. */
export const SHAKE: readonly Key[] = [
  { at: 0, y: 0 },
  { at: 60, y: 5 },
  { at: 120, y: 0 },
  { at: DROP.land - 20, y: 0 },
  { at: DROP.land + 25, y: 9 },
  { at: DROP.land + 80, y: -3 },
  { at: DROP.land + 130, y: 0 },
];

/** From where a flap hangs, to open, in its own angle. */
export const flapOpens = (tilt: number): Key[] => [
  { at: 0, r: 0, ease: "in" },
  { at: 120, r: 96 - tilt, ease: "out" },
  { at: 230, r: 82 - tilt, ease: "inOut" },
  { at: 330, r: 90 - tilt },
];
export const FLAP_CLOSES: readonly Key[] = [
  { at: 0, r: 90, ease: "in" },
  { at: 130, r: -3 },
  { at: 170, r: 0 },
];
export const blockReturns = (height: number): Key[] => [
  { at: 0, y: -height * 0.5, s: 0.7, o: 0 },
  { at: 120, y: -height * 0.5, s: 0.7, o: 0, ease: "out" },
  { at: 240, y: 0, sx: 1.05, sy: 0.93, o: 1, ease: "inOut" },
  { at: BACK, sx: 1, sy: 1 },
];

export interface Fall {
  /** From the middle of the bin's opening, and the lip. */
  middle: number;
  lip: number;
  /** Which of those who fall, and how many they are. */
  index: number;
  count: number;
}

/** One or two stay stuck in the bin, half out of it. */
export const sticksOut = ({ index, count }: Pick<Fall, "index" | "count">): boolean => index >= count - 2;

/**
 * Where a block goes, in the frame of its own flap, which hangs by `tilt`: down behind the front of the bin, turning,
 * drawn towards the middle.
 */
export function blockFalls(cell: Cell, fall: Fall): Key[] {
  const { index, count } = fall;
  const out = sticksOut(fall);
  const side = index % 2 ? -1 : 1;
  const alone = count === 1;
  const x0 = cell.x + cell.width / 2;
  const y0 = cell.y + cell.block.height / 2;
  // Two that stick out stay apart.
  const target = out ? fall.middle + (alone ? 0 : (index === count - 1 ? 1 : -1) * cell.block.width * 0.42) : fall.middle + (x0 - fall.middle) * 0.5;
  const dx = target - x0;
  const dy = fall.lip + (out ? -cell.block.height * 0.16 : cell.block.height * 0.9 + 20) - y0;
  const turn = side * (out ? 15 : 24 + ((index * 7) % 20));
  const at = LET_GO + index * Math.min(24, 120 / count);
  const land = Math.max(at + 200, DROP.land - (count - 1 - index) * 8);
  const a = (-cell.tilt * Math.PI) / 180;
  const local = (x: number, y: number) => ({ x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) });
  const big = index % 3 === 0 ? 1.28 : 1.08;
  return [
    { at, r: 0, ease: "fall" },
    { at: at + (land - at) * 0.6, ...local(dx * 0.5, dy * 0.45), r: turn * 0.7 - cell.tilt, s: big, ease: "fall" },
    { at: land, ...local(dx, dy), r: turn - cell.tilt, s: 1, ease: "out" },
    ...(out ? ([{ at: land + 60, ...local(dx, dy + 10), r: turn * 1.25 - cell.tilt, ease: "inOut" }, { at: land + 140, ...local(dx, dy), r: turn - cell.tilt }] as Key[]) : [{ at: land + 1, o: 0 }]),
  ];
}
