import { Easing, Keyframe, ReduceMotion } from "react-native-reanimated";
import { scaled } from "@crew/design-tokens";

// How things go away: quick, towards somewhere, while what follows has already started. Never one frame, never a wait.

const MS = 140;
const out = Easing.bezier(0.5, 0, 0.9, 0.5);
type Move = { x?: number; y?: number; r?: number; s?: number };

/** Stays as it is while what replaces it covers it. */
const held = { opacity: 1 };
const hold = new Keyframe({ from: held, to: held }).duration(scaled(230)).reduceMotion(ReduceMotion.Never);

const leaving = ({ x = 0, y = 0, r = 0, s = 1 }: Move, ms = MS) => {
  const still = [{ translateX: 0 }, { translateY: 0 }, { rotate: "0deg" }, { scale: 1 }];
  const gone = [{ translateX: x }, { translateY: y }, { rotate: `${r}deg` }, { scale: s }];
  return new Keyframe({ from: { opacity: 1, transform: still }, to: { opacity: 0, transform: gone, easing: out } }).duration(scaled(ms)).reduceMotion(ReduceMotion.System);
};

export const LEAVE = {
  down: leaving({ y: 46 }),
  up: leaving({ y: -40 }),
  shrink: leaving({ s: 0.74 }),
  fall: leaving({ y: 60, r: 8 }),
  toLeft: leaving({ x: -120 }),
  toRight: leaving({ x: 120 }),
  right: leaving({ x: 420, y: -30, r: 16 }, 200),
  hold,
} as const;

/** Something heavy, pushed off the table by what takes its place. */
export const pushedOff = (width: number) =>
  new Keyframe({
    from: { opacity: 1, transform: [{ translateX: 0 }, { rotate: "0deg" }] },
    25: { opacity: 1, transform: [{ translateX: 0 }, { rotate: "3deg" }], easing: Easing.out(Easing.quad) },
    to: { opacity: 1, transform: [{ translateX: -width - 40 }, { rotate: "-6deg" }], easing: Easing.bezier(0.4, 0, 0.9, 0.6) },
  })
    .duration(scaled(240))
    .reduceMotion(ReduceMotion.System);

/** Something that hides in its hole: up a little first, then down. */
export const dives = (by: number) =>
  new Keyframe({
    from: { opacity: 1, transform: [{ translateY: 0 }] },
    30: { opacity: 1, transform: [{ translateY: -14 }], easing: Easing.out(Easing.quad) },
    to: { opacity: 1, transform: [{ translateY: by }], easing: Easing.bezier(0.6, 0, 1, 0.7) },
  })
    .duration(scaled(180))
    .reduceMotion(ReduceMotion.System);

/** A panel that goes back out by the edge it came from. */
export const slidesOut = ({ x = 0, y = 0 }: { x?: number; y?: number }) =>
  new Keyframe({ from: { transform: [{ translateX: 0 }, { translateY: 0 }] }, to: { transform: [{ translateX: x }, { translateY: y }], easing: Easing.bezier(0.5, 0, 1, 0.8) } })
    .duration(scaled(190))
    .reduceMotion(ReduceMotion.System);
