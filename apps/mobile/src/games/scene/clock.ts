import { useEffect } from "react";
import { Easing, ReduceMotion, withDelay, withTiming, type SharedValue } from "react-native-reanimated";
import { scaled } from "@crew/design-tokens";
import { useTimers } from "./useTimers";

/**
 * Starts a clock, in ms. Always at its real speed, Reduce Motion included: the scene then draws short fades on
 * the same clocks, where Reanimated would jump to the end.
 */
export function run(clock: SharedValue<number>, length: number, from = 0): void {
  clock.value = from;
  clock.value = withTiming(length, { duration: scaled(length - from), easing: Easing.linear, reduceMotion: ReduceMotion.Never });
}

/** The same, once what it moves is on the screen: a slow first frame delays the movement instead of eating it. */
export function runOnceDrawn(clock: SharedValue<number>, length: number): void {
  clock.value = 0;
  clock.value = withDelay(34, withTiming(length, { duration: scaled(length), easing: Easing.linear, reduceMotion: ReduceMotion.Never }), ReduceMotion.Never);
}

/** In calm mode nothing moves: the clock is at its end from the first frame. */
export function play(clock: SharedValue<number>, length: number, calm: boolean): void {
  if (calm) clock.value = length;
  else runOnceDrawn(clock, length);
}

/** A small sign of life while the table talks: `times` short movements, then rest. Never an endless loop. */
export function useIdle(clock: SharedValue<number>, active: boolean, { length, first, every, times }: { length: number; first: number; every: number; times: number }): void {
  const { after, cancel } = useTimers<"idle">();
  useEffect(() => {
    if (!active) return;
    const step = (left: number) => {
      run(clock, length);
      if (left > 1) after("idle", every, () => step(left - 1));
    };
    after("idle", first, () => step(times));
    return () => {
      cancel("idle");
      clock.value = length;
    };
  }, [active, length, first, every, times]);
}
