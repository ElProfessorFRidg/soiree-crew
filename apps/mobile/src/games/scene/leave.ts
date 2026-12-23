import { Easing, Keyframe, ReduceMotion } from "react-native-reanimated";
import { scaled } from "@crew/design-tokens";

// How things go away: quick, towards somewhere, while what follows has already started. Never one frame, never a wait.

const MS = 140;
const out = Easing.bezier(0.5, 0, 0.9, 0.5);
type Move = { x?: number; y?: number; r?: number; s?: number };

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
} as const;
