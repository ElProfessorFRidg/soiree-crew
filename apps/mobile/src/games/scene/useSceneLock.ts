import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export interface SceneLock {
  /** For the look of the buttons: they stay down while a tap would do nothing. */
  locked: boolean;
  /** For the handlers, true at once, before React has drawn anything. */
  isLocked: () => boolean;
  /** Ignores touches for so long from now. Never shortens a lock already there. */
  lock: (ms: number) => void;
  /** What it was waiting for will not come. */
  free: () => void;
}

/**
 * One lock for every button of a scene. The tap that lit the fuse is not a pass, and the one that was
 * meant for "pass" is not "next round": each change under the finger starts it again.
 */
export function useSceneLock(initialMs: number): SceneLock {
  const [locked, setLocked] = useState(true);
  const until = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lock = useCallback((ms: number) => {
    const end = Date.now() + ms;
    if (end <= until.current) return;
    until.current = end;
    setLocked(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setLocked(false), ms);
  }, []);
  useEffect(() => {
    lock(initialMs);
    return () => {
      if (timer.current) clearTimeout(timer.current);
      until.current = 0;
    };
  }, [initialMs, lock]);
  const free = useCallback(() => {
    until.current = 0;
    if (timer.current) clearTimeout(timer.current);
    setLocked(false);
  }, []);
  const isLocked = useCallback(() => Date.now() < until.current, []);
  return useMemo(() => ({ locked, isLocked, lock, free }), [locked, isLocked, lock, free]);
}
