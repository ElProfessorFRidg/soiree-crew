import { metersBetween, type Point } from "./distance";

// Where am I: at home, in one of the crew's bars, at someone's place? Worked out on the phone from
// a position that never leaves it. It only fills in an answer the person sees and can change.

/** What the person is offered first. "friend": neither home nor a known bar, so perhaps at someone's. */
export type PlaceGuess = { kind: "venue"; venueId: string; name: string } | { kind: "me" } | { kind: "friend" };

export interface NearbyVenue extends Point {
  id: string;
  name: string;
}

export interface PlaceReading {
  /** Nearest first. Every one of them fits the position. */
  near: PlaceGuess[];
  /** Set only when a single answer fits: two neighbours are for the person to tell apart. */
  guess: PlaceGuess | null;
}

/** A fix worse than this could be two streets away. */
const MAX_ACCURACY_M = 150;
/** From the pin of a bar to its far wall, or from the bed to the door. */
const PLACE_RADIUS_M = 60;
/** Bars offered at most: a street full of them is a list, not a guess. */
const MAX_VENUES = 3;

const NOTHING: PlaceReading = { near: [], guess: null };

export function guessPlace(here: (Point & { accuracy: number | null }) | null, homes: readonly Point[], venues: readonly NearbyVenue[]): PlaceReading {
  if (!here || here.accuracy === null || here.accuracy > MAX_ACCURACY_M) return NOTHING;
  const reach = PLACE_RADIUS_M + here.accuracy;
  const bars = venues
    .map((v) => ({ away: metersBetween(here, v), place: { kind: "venue" as const, venueId: v.id, name: v.name } }))
    .filter((b) => b.away <= reach)
    .sort((a, b) => a.away - b.away)
    .slice(0, MAX_VENUES);
  const home = Math.min(Infinity, ...homes.map((h) => metersBetween(here, h)));
  const near: { away: number; place: PlaceGuess }[] = [...bars, ...(home <= reach ? [{ away: home, place: { kind: "me" as const } }] : [])].sort((a, b) => a.away - b.away);
  if (near.length) return { near: near.map((n) => n.place), guess: near.length === 1 ? near[0]!.place : null };
  // Without a known home, "not at home" is not known either.
  return homes.length ? { near: [], guess: { kind: "friend" } } : NOTHING;
}
