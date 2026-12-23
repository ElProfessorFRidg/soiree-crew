import { useAppStore } from "@/state/store";
import type { MessageKey } from "./types";

/** Recurring lines with written variants (SLOP-11): `${base}.v1` to `${base}.v8` in every catalogue. */
export const VARIANTS = 8;
/** The reminders that come back often in a night get a longer list. */
const COUNTS: Partial<Record<Base, number>> = {
  "greeting.afternoon": 12,
  "greeting.apero": 12,
  "greeting.evening": 12,
  "greeting.friday": 6,
  "greeting.sunday": 6,
  "greeting.partyTonight": 6,
  "greeting.hydrated": 6,
  "greeting.newYear": 5,
  "greeting.christmas": 5,
  "greeting.halloween": 5,
  "greeting.thursday": 6,
  "greeting.saturday": 6,
  "reminders.waterSince": 20,
  "reminders.waterNone": 20,
  "reminders.waterAsk": 12,
  "reminders.waterStreak": 10,
  "reminders.foodBody": 10,
  "reminders.paceBody": 10,
  "reminders.rideBody": 10,
  "reminders.morningBody": 10,
  "reminders.morningSolo": 8,
  "reminders.comebackBody": 12,
  "reminders.outingBody": 12,
  "drive.notifBody": 6,
  "drive.notifBodyOver": 6,
  "drive.drank": 4,
  "drive.dontDrink": 4,
  "drive.phone": 4,
  "drive.options": 4,
};

type Base =
  | "greeting.lateNight"
  | "greeting.morning"
  | "greeting.afternoon"
  | "greeting.apero"
  | "greeting.evening"
  | "greeting.home"
  | "greeting.driver"
  | "greeting.firstRound"
  | "greeting.climbing"
  | "greeting.quietMorning"
  | "greeting.friday"
  | "greeting.sunday"
  | "greeting.partyTonight"
  | "greeting.hydrated"
  | "greeting.newYear"
  | "greeting.christmas"
  | "greeting.halloween"
  | "greeting.thursday"
  | "greeting.saturday"
  | "reminders.waterSince"
  | "reminders.waterNone"
  | "reminders.waterAsk"
  | "reminders.waterStreak"
  | "reminders.foodBody"
  | "reminders.paceBody"
  | "reminders.rideBody"
  | "reminders.morningBody"
  | "reminders.morningSolo"
  | "reminders.limitBody"
  | "reminders.partySoonBody"
  | "reminders.peakBody"
  | "reminders.launchBody"
  | "reminders.comebackBody"
  | "reminders.outingBody"
  | "reminders.birthdayBody"
  | "homeCheck.notifBody"
  | "recap.notifBody"
  | "drive.notifBody"
  | "drive.notifBodyOver"
  | "drive.drank"
  | "drive.dontDrink"
  | "drive.phone"
  | "drive.options";

/** The lines to draw from: not the ones of the last times, up to half of the pool. */
export function freshVariants(count: number, recent: readonly number[]): number[] {
  const seen = new Set(recent.slice(-Math.floor(count / 2)));
  return Array.from({ length: count }, (_, i) => i + 1).filter((i) => !seen.has(i));
}

/**
 * SLOP-11: a line only comes back once half of its pool has been shown to this person. One pick per
 * occasion (a day part, a reminder): the screen re-rendering keeps the line; the next occasion gets another one.
 */
export function variantKey(base: Base, occasion: string): MessageKey {
  const memory = useAppStore.getState().copyVariants[base];
  if (memory?.occasion === occasion) return `${base}.v${memory.index}` as MessageKey;
  const count = COUNTS[base] ?? VARIANTS;
  const recent = memory?.recent ?? (memory ? [memory.index] : []);
  const others = freshVariants(count, recent);
  const index = others[Math.floor(Math.random() * others.length)]!;
  // Written after render, in a microtask: a store update during render would warn.
  queueMicrotask(() => useAppStore.setState((s) => ({ copyVariants: { ...s.copyVariants, [base]: { index, occasion, recent: [...recent, index].slice(-Math.floor(count / 2)) } } })));
  return `${base}.v${index}` as MessageKey;
}
