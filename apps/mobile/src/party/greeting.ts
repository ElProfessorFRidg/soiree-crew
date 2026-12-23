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
  | "greeting.newYear"
  | "greeting.christmas"
  | "greeting.halloween"
  | "greeting.thursday"
  | "greeting.saturday";

export type Feast = "newYear" | "christmas" | "halloween";

export interface GreetingSituation {
  hour: number;
  /** The evening it belongs to: at 1 am on a Saturday it is still Friday's. 0 is Sunday. */
  weekday: number;
  /** The feast of that evening, until everyone is in bed. */
  feast: Feast | null;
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
/** The evenings that have their own lines. Christmas is in January where Russian is spoken. */
export function feastOf(evening: Date, language: string): Feast | null {
  const [month, day] = [evening.getMonth() + 1, evening.getDate()];
  if (month === 12 && day === 31) return "newYear";
  if (month === 10 && day === 31) return "halloween";
  if (language === "ru" ? month === 1 && day === 7 : month === 12 && (day === 24 || day === 25)) return "christmas";
  return null;
}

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
  if (s.feast === "newYear") return "greeting.newYear";
  if (s.partyLater) return "greeting.partyTonight";
  if (s.feast) return `greeting.${s.feast}`;
  if (s.weekday === 5 && s.hour >= 14 && s.hour < 21) return "greeting.friday";
  if (s.weekday === 6 && s.hour < 21) return "greeting.saturday";
  if (s.weekday === 4 && s.hour >= 17 && s.hour < 21) return "greeting.thursday";
  if (s.weekday === 0 && s.drinksTonight === 0) return "greeting.sunday";
  if (s.hour < 17) return "greeting.afternoon";
  if (s.hour < 21) return "greeting.apero";
  return "greeting.evening";
}
