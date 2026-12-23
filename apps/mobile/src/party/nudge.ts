const NUDGE_AFTER_MS = 75 * 60_000;
const NUDGE_EVERY_MS = 90 * 60_000;

export interface NudgeSituation {
  startsAt: number;
  /** My first sign of being there, or null; undefined on a server that does not say. */
  arrivedAt: number | null | undefined;
  /** The last drink or water of this evening. */
  lastLogAt: number | null;
  dismissedAt: number | null;
  trip?: boolean;
  now: number;
}

/** QOL-32: a long while at the party with nothing logged. Someone who just came in, or is not there, forgot nothing. */
export function nudgeDue({ startsAt, arrivedAt, lastLogAt, dismissedAt, trip = false, now }: NudgeSituation): boolean {
  if (trip && lastLogAt === null) return false;
  const loggedHere = lastLogAt !== null && lastLogAt >= startsAt ? lastLogAt : null;
  const here = arrivedAt === undefined ? startsAt : (arrivedAt ?? loggedHere);
  if (here === null) return false;
  return now - Math.max(here, lastLogAt ?? 0) >= NUDGE_AFTER_MS && (dismissedAt === null || now - dismissedAt >= NUDGE_EVERY_MS);
}
