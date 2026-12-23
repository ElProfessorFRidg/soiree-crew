import { useCallback, useRef, useState } from "react";
import { useT } from "@/i18n";
import { ApiError } from "@/server/api";
import { failureMessage, showFailure } from "@/server/errors";
import { Button } from "./Button";
import { Panel } from "./controls";
import { SkeletonRows } from "./Skeleton";
import { Text } from "./Text";

/**
 * Follows what a page loads. A first load that fails takes the place of the page (see `Loading`), so
 * nobody waits in front of grey bars; a later one only says so in a toast, and what is on screen stays.
 * `fresh` when the page was emptied for something else: that load counts as a first one again.
 */
export function useLoading(): { problem: unknown; follow: (request: Promise<unknown>, fresh?: boolean) => Promise<void> } {
  const i18n = useT();
  const loaded = useRef(false);
  const latest = useRef(0);
  const [problem, setProblem] = useState<unknown>(null);
  const follow = useCallback(
    (request: Promise<unknown>, fresh = false) => {
      const turn = ++latest.current;
      if (fresh) loaded.current = false;
      if (!loaded.current) setProblem(null);
      return request.then(
        () => {
          loaded.current = true;
          setProblem(null);
        },
        (error: unknown) => {
          if (loaded.current) showFailure(i18n)(error);
          else if (turn === latest.current) setProblem(error ?? new Error("unknown"));
        },
      );
    },
    [i18n],
  );
  return { problem, follow };
}

/** Gone, refused or a broken link: asking again gives the same answer. */
const FINAL = new Set([400, 403, 404, 410]);
export const isFinal = (problem: unknown) => problem instanceof ApiError && problem.failure.kind === "http" && FINAL.has(problem.failure.status);

/** What stands in for a page: grey bars while it loads, what went wrong and a way to try again when it did not. */
export function Loading({ problem, onRetry, rows }: { problem: unknown; onRetry: () => unknown; rows?: number }) {
  const i18n = useT();
  if (problem === null) return <SkeletonRows {...(rows ? { rows } : {})} />;
  return (
    <Panel>
      <Text accessibilityLiveRegion="polite">{failureMessage(problem, i18n)}</Text>
      {isFinal(problem) ? null : <Button label={i18n.t("common.retry")} variant="secondary" height={48} onPress={() => void onRetry()} />}
    </Panel>
  );
}
