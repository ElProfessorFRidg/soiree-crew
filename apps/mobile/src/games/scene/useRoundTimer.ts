import { useRef, useState } from "react";
import { haptic } from "@/motion/haptics";
import { useTicker } from "../hooks";

/** O-47: ms left of the round. Starts again with every `roundKey`, buzzes once at zero, never runs when `seconds` is 0. */
export function useRoundTimer(seconds: number, roundKey: string | number, paused = false): number {
  const round = `${roundKey}|${seconds}`;
  const [clock, setClock] = useState({ round, left: seconds * 1000 });
  // Before anything is drawn: the first frame of a round never shows the end of the last one.
  const now = clock.round === round ? clock : { round, left: seconds * 1000 };
  if (now !== clock) setClock(now);
  const { left } = now;
  const buzzed = useRef("");
  useTicker(
    seconds > 0 && !paused && left > 0,
    (delta) => {
      const next = Math.max(0, left - delta);
      setClock({ round, left: next });
      if (next > 0 || buzzed.current === round) return;
      buzzed.current = round;
      haptic.error();
    },
    200,
  );
  return left;
}
