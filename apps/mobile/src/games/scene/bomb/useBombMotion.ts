import { useMemo } from "react";
import { Easing, ReduceMotion, useSharedValue, withDelay, withTiming, type SharedValue } from "react-native-reanimated";
import { scaled } from "@crew/design-tokens";
import { TIMES } from "./motion";

/** Every clock of the scene, in ms. A clock at the end of its movement is a movement that is over. */
export interface BombMotion {
  /** Which of the two bombs is the one in play. */
  front: SharedValue<number>;
  /** Since the last pass. */
  pass: SharedValue<number>;
  /** Since the bomb arrived, and how: 1 set down, 2 rolled in for the next round. */
  enter: SharedValue<number>;
  arrival: SharedValue<number>;
  /** Since the fuse was lit, -1 before. */
  light: SharedValue<number>;
  /** 0 to 1, over the longest fuse there can be. */
  danger: SharedValue<number>;
  tick: SharedValue<number>;
  lean: SharedValue<number>;
  step: SharedValue<number>;
  now: SharedValue<number>;
  paused: SharedValue<boolean>;
  /** Since the explosion, -1 before. */
  boom: SharedValue<number>;
  /** Since the last round started to leave, -1 before. */
  leave: SharedValue<number>;
  /** Since a finger came down on the bomb itself. */
  press: SharedValue<number>;
}

export function useBombMotion(): BombMotion {
  const front = useSharedValue(0);
  const pass = useSharedValue<number>(TIMES.pass);
  const enter = useSharedValue(0);
  const arrival = useSharedValue(1);
  const light = useSharedValue(-1);
  const danger = useSharedValue(0);
  const tick = useSharedValue(1_000);
  const lean = useSharedValue(1);
  const step = useSharedValue(1_000);
  const now = useSharedValue(0);
  const paused = useSharedValue(false);
  const boom = useSharedValue(-1);
  const leave = useSharedValue(-1);
  const press = useSharedValue(1_000);
  return useMemo(
    () => ({ front, pass, enter, arrival, light, danger, tick, lean, step, now, paused, boom, leave, press }),
    [front, pass, enter, arrival, light, danger, tick, lean, step, now, paused, boom, leave, press],
  );
}

/**
 * Starts a clock. Always at its real speed, Reduce Motion included: the scene then draws short fades on the
 * same clocks (bomb/motion.ts), where Reanimated would jump to the end.
 */
export function run(clock: SharedValue<number>, length: number): void {
  clock.value = 0;
  clock.value = withTiming(length, { duration: scaled(length), easing: Easing.linear, reduceMotion: ReduceMotion.Never });
}

/** The same, once what it moves is on the screen: a slow first frame delays the movement instead of eating it. */
export function runOnceDrawn(clock: SharedValue<number>, length: number): void {
  clock.value = 0;
  clock.value = withDelay(34, withTiming(length, { duration: scaled(length), easing: Easing.linear, reduceMotion: ReduceMotion.Never }), ReduceMotion.Never);
}
