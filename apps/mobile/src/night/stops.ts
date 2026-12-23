import { addDays } from "@/party/times";
import type { Stop } from "@/server/crewData";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
export const STOP_STEP_MIN = 15;
const STEP_MS = STOP_STEP_MIN * 60_000;
/** The server's window: an hour before the party to six hours after it. */
const BEFORE_MS = HOUR_MS;
const AFTER_MS = 6 * HOUR_MS;

type Times = { startsAt: number; endsAt: number };

export const stopWindow = (party: Times): { min: number; max: number } => ({
  min: Math.ceil((party.startsAt - BEFORE_MS) / STEP_MS) * STEP_MS,
  max: Math.floor((party.endsAt + AFTER_MS) / STEP_MS) * STEP_MS,
});

/** Past this, a stop nobody announced is where everyone already is, as long as there is one after it. */
const THERE_MS = 45 * 60_000;

/** Where everyone goes next: the first stop still ahead after the last one they left for. */
export function nextStop(stops: readonly Stop[], now: number): Stop | null {
  let next = stops.reduce((found, s, i) => (s.movedAt !== null ? i : found), -1) + 1;
  while (next < stops.length - 1 && stops[next]!.at < now - THERE_MS) next += 1;
  return stops[next] ?? null;
}

/** What the time field starts on: two hours after the last stop, else the start of the party, never in the past. */
export function proposedAt(stops: readonly Stop[], party: Times, now: number): number {
  const { min, max } = stopWindow(party);
  const last = stops[stops.length - 1];
  const wanted = Math.max(last ? last.at + 2 * HOUR_MS : party.startsAt, now + STEP_MS);
  return Math.min(Math.max(Math.ceil(wanted / STEP_MS) * STEP_MS, min), max);
}

/** A clock time picked on a wheel, on the day of the party it can only mean: the one closest to what was there. */
export function onTheNight(picked: number, before: number, party: Times): number {
  const { min, max } = stopWindow(party);
  const clock = new Date(picked);
  const day = new Date(before);
  day.setHours(clock.getHours(), clock.getMinutes(), 0, 0);
  const options = [addDays(day.getTime(), -1), day.getTime(), addDays(day.getTime(), 1)].filter((at) => at >= min && at <= max);
  if (!options.length) return Math.min(Math.max(day.getTime(), min), max);
  return options.reduce((best, at) => (Math.abs(at - before) < Math.abs(best - before) ? at : best));
}

/** Longer than this, a stop needs its day too. */
export const severalDays = (party: Times): boolean => party.endsAt - party.startsAt > DAY_MS;
