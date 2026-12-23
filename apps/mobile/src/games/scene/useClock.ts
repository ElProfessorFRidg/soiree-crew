import { useEffect } from "react";
import { useSharedValue, type SharedValue } from "react-native-reanimated";
import { play } from "./clock";

/** A clock that starts with what it moves, and is already at its end in calm mode. */
export function useClock(length: number, calm: boolean): SharedValue<number> {
  const clock = useSharedValue(calm ? length : 0);
  useEffect(() => play(clock, length, calm), []);
  return clock;
}
