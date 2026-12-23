import { useCallback, useEffect, useRef, useState } from "react";
import { showFailure } from "@/server/errors";
import { onLiveHint } from "@/server/liveHints";
import { useT } from "@/i18n";
import { useLoading } from "@/ui/Loading";

/** When a socket is down, what others do still shows up at this pace. */
const REFRESH_MS = 20_000;

/**
 * A page about the party that several phones change at once: loaded on opening, again whenever the party
 * moves, and after each of my own actions. An answer older than the last one asked for is dropped.
 */
export function usePartyPage<T>(fetch: () => Promise<T>) {
  const i18n = useT();
  const [data, setData] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const latest = useRef(0);
  const { problem, follow } = useLoading();

  const load = useCallback(() => {
    const turn = ++latest.current;
    return follow(
      fetch().then((next) => {
        if (turn === latest.current) setData(next);
      }),
    );
  }, [fetch, follow]);

  useEffect(() => {
    void load();
    // In the background nothing complains: the page keeps what it has until the next answer.
    const quiet = () => {
      if (running.current) return;
      const turn = ++latest.current;
      void fetch()
        .then((next) => {
          if (turn === latest.current) setData(next);
        })
        .catch(() => undefined);
    };
    const off = onLiveHint((hint) => {
      if (hint === "party.changed" || hint === "open") quiet();
    });
    const timer = setInterval(quiet, REFRESH_MS);
    return () => {
      off();
      clearInterval(timer);
    };
  }, [load, fetch]);

  /** One action at a time; `action` may answer with the page it leads to, else the page is asked again. */
  const act = useCallback(
    async (action: () => Promise<T | unknown>, answers = false): Promise<boolean> => {
      if (running.current) return false;
      running.current = true;
      setBusy(true);
      const turn = ++latest.current;
      try {
        const answer = await action();
        const next = answers ? (answer as T) : await fetch();
        if (turn === latest.current) setData(next);
        return true;
      } catch (error) {
        showFailure(i18n)(error);
        // Refused because someone was faster: what is there now explains why.
        await fetch()
          .then((next) => {
            if (turn === latest.current) setData(next);
          })
          .catch(() => undefined);
        return false;
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [fetch, i18n],
  );

  return { data, busy, problem, load, act };
}
