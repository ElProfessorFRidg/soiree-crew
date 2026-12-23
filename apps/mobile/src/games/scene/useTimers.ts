import { useEffect, useMemo, useRef } from "react";
import { scaled } from "@crew/design-tokens";

/** Timers of one screen: named, so that starting one again replaces it, and gone with the screen. */
export function useTimers<Name extends string>(): { after: (name: Name, ms: number, run: () => void) => void; cancel: (...names: Name[]) => void } {
  const timers = useRef(new Map<Name, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const all = timers.current;
    return () => {
      for (const timer of all.values()) clearTimeout(timer);
      all.clear();
    };
  }, []);
  return useMemo(() => {
    const cancel = (...names: Name[]) => {
      for (const name of names) {
        clearTimeout(timers.current.get(name));
        timers.current.delete(name);
      }
    };
    return {
      cancel,
      after: (name, ms, run) => {
        cancel(name);
        timers.current.set(
          name,
          setTimeout(() => {
            timers.current.delete(name);
            run();
          }, scaled(ms)),
        );
      },
    };
  }, []);
}
