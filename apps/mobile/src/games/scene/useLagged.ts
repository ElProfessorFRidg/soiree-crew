import { useLayoutEffect, useState } from "react";
import { useTimers } from "./useTimers";

/**
 * The value as it was, until `ms` after it changed: what is told waits for what is shown. A newer value starts the
 * wait again, and 0 follows at once.
 */
export function useLagged<T>(value: T, ms: number): T {
  const [late, setLate] = useState(value);
  const { after, cancel } = useTimers<"late">();
  useLayoutEffect(() => {
    if (late === value) return cancel("late");
    if (ms <= 0) {
      cancel("late");
      setLate(value);
    } else after("late", ms, () => setLate(value));
  }, [value]);
  return ms <= 0 ? value : late;
}
