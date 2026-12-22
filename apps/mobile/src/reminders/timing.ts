const MINUTE_MS = 60_000;
/** Never two water reminders closer than this. */
const WATER_MIN_GAP_MS = 20 * MINUTE_MS;
/** A reminder nobody answers comes back later and later, up to this gap: someone who does not log water is left alone. */
const WATER_MAX_GAP_MS = 80 * MINUTE_MS;
/** This long after the last glass the night is over for water reminders, whatever the estimate still says. */
const WATER_UNTIL_MS = 3 * 60 * MINUTE_MS;
/** From this many drinks in a row without water, the line counts them. */
const STREAK_FROM = 2;
/** Warn this far below the personal limit (O-26). */
const LIMIT_MARGIN = 0.05;
/** The limit warning goes this long before the estimated peak. */
const LIMIT_LEAD_MS = 15 * MINUTE_MS;

/** One occasion per night: noon to noon. */
export const nightOf = (at: number) => new Date(at - 12 * 60 * MINUTE_MS).toDateString();

/** The water reminder waiting to go off, the last one that did, and how many went by since the last glass of water. */
export interface WaterReminder {
  pendingAt: number | null;
  shownAt: number | null;
  ignored?: number;
}

/** A pending reminder whose time has come was shown. */
export function settledWater(reminder: WaterReminder, now: number): WaterReminder {
  return reminder.pendingAt !== null && reminder.pendingAt <= now ? { pendingAt: null, shownAt: reminder.pendingAt, ignored: (reminder.ignored ?? 0) + 1 } : reminder;
}

/** When the drinks and the water of tonight ask for the next reminder, or null once the night is over. */
export function waterDue({ drinks, water }: { drinks: readonly number[]; water: readonly number[] }, intervalMs: number, afterDryDrinkMs: number, now: number): number | null {
  const sorted = drinks.filter((at) => at <= now).sort((a, b) => b - a);
  const last = sorted[0];
  if (last === undefined || now - last >= WATER_UNTIL_MS) return null;
  const lastWater = Math.max(0, ...water);
  const due = Math.max(lastWater, last) + intervalMs;
  const dry = last > lastWater && lastWater < (sorted[1] ?? 0);
  return dry ? Math.min(due, last + afterDryDrinkMs) : due;
}

export type WaterLine =
  | { base: "reminders.waterAsk" | "reminders.waterNone" }
  | { base: "reminders.waterStreak"; count: number }
  | { base: "reminders.waterSince"; sinceMs: number };

/**
 * What the water reminder says at `at`, from tonight's glasses alone. Someone who does not write
 * their water down (`logs` false) is only offered a glass: nobody knows what they really drank.
 */
export function waterLine({ drinks, water }: { drinks: readonly number[]; water: readonly number[] }, logs: boolean, at: number): WaterLine {
  if (!logs) return { base: "reminders.waterAsk" };
  const lastWater = Math.max(0, ...water);
  const count = drinks.filter((d) => d > lastWater).length;
  if (count >= STREAK_FROM) return { base: "reminders.waterStreak", count };
  return lastWater > 0 ? { base: "reminders.waterSince", sinceMs: at - lastWater } : { base: "reminders.waterNone" };
}

/**
 * When the next water reminder goes off, `due` being when the drinks and the water ask for it. The
 * gap counts from the last one shown: opening the app over and over never puts it off.
 */
export function nextWaterAt(due: number, { pendingAt, shownAt, ignored = 0 }: WaterReminder, now: number): number {
  const gap = Math.min(WATER_MAX_GAP_MS, WATER_MIN_GAP_MS * 2 ** Math.max(0, ignored - 1));
  const earliest = Math.max(due, shownAt === null ? 0 : shownAt + gap);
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
