const MINUTE_MS = 60_000;
/** Never two water reminders closer than this. */
const WATER_MIN_GAP_MS = 20 * MINUTE_MS;
/** Warn this far below the personal limit (O-26). */
const LIMIT_MARGIN = 0.05;
/** The limit warning goes this long before the estimated peak. */
const LIMIT_LEAD_MS = 15 * MINUTE_MS;

/** One occasion per night: noon to noon. */
export const nightOf = (at: number) => new Date(at - 12 * 60 * MINUTE_MS).toDateString();

/** The water reminder waiting to go off, and the last one that did. */
export interface WaterReminder {
  pendingAt: number | null;
  shownAt: number | null;
}

/** A pending reminder whose time has come was shown. */
export function settledWater(reminder: WaterReminder, now: number): WaterReminder {
  return reminder.pendingAt !== null && reminder.pendingAt <= now ? { pendingAt: null, shownAt: reminder.pendingAt } : reminder;
}

/**
 * When the next water reminder goes off, `due` being when the drinks and the water ask for it. The
 * gap counts from the last one shown: opening the app over and over never puts it off.
 */
export function nextWaterAt(due: number, { pendingAt, shownAt }: WaterReminder, now: number): number {
  const earliest = Math.max(due, shownAt === null ? 0 : shownAt + WATER_MIN_GAP_MS);
  const at = Math.max(earliest, now + MINUTE_MS);
  return pendingAt !== null && pendingAt > now && pendingAt >= earliest ? Math.min(at, pendingAt) : at;
}

/**
 * When to warn before the personal limit (O-26), or null: once a night, and only while the peak is
 * still ahead. After it, `peak` is the highest point already passed.
 */
export function limitWarningAt(peak: { bac: number; at: number } | null, limit: number, warnedAt: number | null, now: number): number | null {
  if (!peak || peak.bac < limit - LIMIT_MARGIN) return null;
  if (warnedAt !== null && warnedAt <= now && nightOf(warnedAt) === nightOf(now)) return null;
  const at = Math.max(now + MINUTE_MS, peak.at - LIMIT_LEAD_MS);
  return at < peak.at ? at : null;
}
