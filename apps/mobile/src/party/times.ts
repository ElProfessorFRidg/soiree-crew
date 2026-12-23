// The times of a party as the form counts them: minutes after midnight of its day, past 24 h after midnight.

export const STEP_MIN = 30;
const DAY_MIN = 24 * 60;
/** A trip ends in the afternoon of its last day unless told otherwise. */
export const TRIP_END_MIN = 18 * 60;
const START_FROM = 12 * 60;
const START_UNTIL = 30 * 60;
const NIGHT_MAX_MIN = 16 * 60;
export const TRIP_MAX_DAYS = 9;
/** A start up to this hour belongs to the evening before. */
const EVENING_BEFORE_MIN = 6 * 60;

export interface PartySlot {
  kind: "party" | "trip";
  /** Midnight of the day it starts, on the phone's clock. */
  day: number;
  start: number;
  /** End of a night, in minutes of its first day. */
  end: number;
  /** A trip's last day, in days after the first, and the time it ends that day. */
  tripDays: number;
  tripEnd: number;
}

/** By the calendar, not by 24 h: a day is an hour shorter or longer when the clocks change. */
export function addDays(day: number, days: number): number {
  const date = new Date(day);
  date.setDate(date.getDate() + days);
  return date.getTime();
}

export function atMinutes(day: number, minutes: number): number {
  return new Date(day).setHours(0, minutes, 0, 0);
}

/**
 * The wheel gives a clock time; the party counts minutes from the day it starts, past 24 h after
 * midnight. A time earlier than `from` is the next morning. Snapped to the stepper's step.
 */
export function pickedMinutes(at: number, from: number): number {
  const picked = new Date(at);
  let minutes = picked.getHours() * 60 + picked.getMinutes();
  while (minutes < from) minutes += DAY_MIN;
  if (minutes - DAY_MIN >= from) minutes -= DAY_MIN;
  return Math.round(minutes / STEP_MIN) * STEP_MIN;
}

export function slotTimes(slot: PartySlot): { startsAt: number; endsAt: number } {
  return {
    startsAt: atMinutes(slot.day, slot.start),
    endsAt: slot.kind === "trip" ? atMinutes(addDays(slot.day, slot.tripDays), slot.tripEnd) : atMinutes(slot.day, slot.end),
  };
}

/** What each control may be set to, the others being what they are. */
export function slotLimits(slot: PartySlot): Record<"start" | "end" | "tripEnd", { min: number; max: number }> {
  return {
    start: { min: Math.min(START_FROM, slot.start), max: Math.max(START_UNTIL, slot.start) },
    end: { min: slot.start + STEP_MIN, max: slot.start + NIGHT_MAX_MIN },
    tripEnd: { min: Math.max(0, slot.start + STEP_MIN - slot.tripDays * DAY_MIN), max: DAY_MIN - STEP_MIN },
  };
}

/** The form's view of a party that exists, to move it. */
export function slotOf(party: { kind: "party" | "trip"; startsAt: number; endsAt: number }): PartySlot {
  const clock = new Date(party.startsAt);
  const minutes = clock.getHours() * 60 + clock.getMinutes();
  const today = clock.setHours(0, 0, 0, 0);
  const before = minutes <= EVENING_BEFORE_MIN;
  const day = before ? addDays(today, -1) : today;
  const end = new Date(party.endsAt);
  const endMinutes = end.getHours() * 60 + end.getMinutes();
  const days = Math.round((end.setHours(0, 0, 0, 0) - day) / (DAY_MIN * 60_000));
  return { kind: party.kind, day, start: before ? minutes + DAY_MIN : minutes, end: days * DAY_MIN + endMinutes, tripDays: Math.max(1, days), tripEnd: endMinutes };
}

/** A later start moves the end of the night along; a trip still ends when it ends. */
export function shiftStart(slot: PartySlot, start: number): PartySlot {
  return { ...slot, start, end: slot.end + start - slot.start };
}
