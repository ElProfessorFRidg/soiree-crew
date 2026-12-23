import { useEffect, useRef, useState } from "react";
import { haptic } from "@/motion/haptics";
import { useTicker } from "../hooks";

/** O-47: ms left of the round. Starts again with every `roundKey`, buzzes once at zero, never runs when `seconds` is 0. */
export function useRoundTimer(seconds: number, roundKey: string | number, paused = false): number {
  const [left, setLeft] = useState(seconds * 1000);
  const buzzed = useRef(false);
  useEffect(() => {
    setLeft(seconds * 1000);
    buzzed.current = false;
  }, [roundKey, seconds]);
  useTicker(
    seconds > 0 && !paused && left > 0,
    (delta) => {
      setLeft((value) => {
        const next = Math.max(0, value - delta);
        if (next === 0 && !buzzed.current) {
          buzzed.current = true;
          haptic.error();
        }
        return next;
      });
    },
    200,
  );
  return left;
}
