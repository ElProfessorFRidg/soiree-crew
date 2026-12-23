import type { BacTrend } from "@crew/bac";

export type GreetingKey =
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
  | "greeting.newYear";

export interface GreetingSituation {
  hour: number;
  /** The evening it belongs to: at 1 am on a Saturday it is still Friday's. 0 is Sunday. */
  weekday: number;
  /** New Year's Eve, until everyone is in bed. */
  newYearsEve: boolean;
  bac: number;
  trend: BacTrend;
  drinksTonight: number;
  waterTonight: number;
  /** Something was drunk, or a party attended, the evening before. */
  outLastNight: boolean;
  /** A party I said yes to starts later today. */
  partyLater: boolean;
  /** How long ago the party going on started, or null outside a party. */
  partyStartedMs: number | null;
  designatedDriver: boolean;
  homeSafe: boolean;
}

/** The first-round lines are about people still arriving: past this, someone with no glass logged just does not log. */
const FIRST_ROUND_MS = 2 * 3_600_000;

/**
 * JOY-02: the Party screen header line follows the night, not only the clock. The situation wins
 * over the hour: home, driving, the first glass not logged yet, a fast climb, the small hours.
 */
export function greetingKey(s: GreetingSituation): GreetingKey {
  if (s.homeSafe) return "greeting.home";
  if (s.partyStartedMs !== null && s.designatedDriver) return "greeting.driver";
  if (s.partyStartedMs !== null && s.partyStartedMs < FIRST_ROUND_MS && s.drinksTonight === 0) return "greeting.firstRound";
  if (s.trend === "rising" && s.bac >= 0.5) return "greeting.climbing";
  if (s.drinksTonight >= 2 && s.waterTonight >= s.drinksTonight) return "greeting.hydrated";
  // "Still standing?" belongs to whoever is still out at 5 am, not to an early riser.
  if (s.hour < 5 || (s.hour < 7 && s.drinksTonight > 0)) return "greeting.lateNight";
  // "Did you sleep?" is for the morning after a night out; the others get a calm one.
  if (s.hour < 11) return s.outLastNight ? "greeting.morning" : "greeting.quietMorning";
  if (s.newYearsEve) return "greeting.newYear";
  if (s.partyLater) return "greeting.partyTonight";
  if (s.weekday === 5 && s.hour >= 14 && s.hour < 21) return "greeting.friday";
  if (s.weekday === 0 && s.drinksTonight === 0) return "greeting.sunday";
  if (s.hour < 17) return "greeting.afternoon";
  if (s.hour < 21) return "greeting.apero";
  return "greeting.evening";
}
