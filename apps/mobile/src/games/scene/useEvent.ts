import { useCallback, useRef } from "react";

/** The same function for the whole life of the screen, that always runs the latest one: memoised drawings stay put. */
export function useEvent<Args extends unknown[]>(run: (...args: Args) => void): (...args: Args) => void {
  const latest = useRef(run);
  latest.current = run;
  return useCallback((...args: Args) => latest.current(...args), []);
}
