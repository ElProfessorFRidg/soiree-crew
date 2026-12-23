import { ethanolGrams } from "@crew/bac";
import type { DrinkEntry, WaterEntry } from "@/sync/types";
import { eveningOf } from "./evening";
import type { DrinkKind } from "./presets";

export type DrinkFamily = "all" | "beer" | "wine" | "spirits" | "cocktail" | "other";
export const DRINK_FAMILIES: readonly DrinkFamily[] = ["all", "beer", "wine", "spirits", "cocktail", "other"];

const FAMILY: Record<DrinkKind, Exclude<DrinkFamily, "all">> = {
  demi: "beer",
  beer: "beer",
  pint: "beer",
  halfPint: "beer",
  cider: "beer",
  seltzer: "beer",
  wine: "wine",
  largeWine: "wine",
  shot: "spirits",
  double: "spirits",
  cocktail: "cocktail",
  soft: "other",
  custom: "other",
};

export function familyOf(kind: DrinkKind): Exclude<DrinkFamily, "all"> {
  return FAMILY[kind] ?? "other";
}

export interface MyStats {
  nights: number;
  drinks: number;
  grams: number;
  perNight: number;
  water: number;
  byFamily: Record<Exclude<DrinkFamily, "all">, number>;
  /** Nights out per weekday, Monday first. */
  weekdays: number[];
  /** Drinks per bucket, oldest first: weeks for short periods, months for a year. */
  buckets: { start: number; count: number }[];
  topKinds: { kind: DrinkKind; name?: string; count: number }[];
}

export type StatsPeriod = "30" | "90" | "365";

/** Midnight on the first day of the week (Monday) or month a moment is in, or of one some weeks or months away. */
function bucketStart(at: number, bucket: "week" | "month", shift = 0): number {
  const date = new Date(at);
  return bucket === "month"
    ? new Date(date.getFullYear(), date.getMonth() + shift, 1).getTime()
    : new Date(date.getFullYear(), date.getMonth(), date.getDate() - ((date.getDay() + 6) % 7) + shift * 7).getTime();
}

/**
 * Where a period starts: on the edge of its first bar, so that bar is not a cut week that looks
 * quiet, and the bars add up to the total above them. A year is this month and the eleven before.
 */
export function statsFrom(period: StatsPeriod, to: number): number {
  return period === "365" ? bucketStart(to, "month", -11) : bucketStart(to - Number(period) * 86_400_000, "week");
}

/**
 * O-81, N-16: personal figures over a period, from this phone's own history. Soft drinks count
 * as drinks only when "other" is picked; nights are nights with at least one alcoholic drink.
 */
export function myStats(
  drinks: readonly DrinkEntry[],
  water: readonly WaterEntry[],
  options: { from: number; to: number; family: DrinkFamily; dayBoundaryHour: number; bucket: "week" | "month" },
): MyStats {
  const evening = eveningOf(drinks, options.dayBoundaryHour);
  const inRange = drinks.filter((d) => d.consumedAt >= options.from && d.consumedAt < options.to);
  const alcoholic = inRange.filter((d) => d.abv > 0);
  const picked = options.family === "all" ? alcoholic : inRange.filter((d) => familyOf(d.kind) === options.family);
  const nights = new Set(picked.filter((d) => d.abv > 0).map((d) => evening(d.consumedAt)));
  const waterIn = water.filter((w) => w.at >= options.from && w.at < options.to).length;
  const byFamily = { beer: 0, wine: 0, spirits: 0, cocktail: 0, other: 0 };
  for (const d of alcoholic) byFamily[familyOf(d.kind)] += 1;

  const weekdays = [0, 0, 0, 0, 0, 0, 0];
  for (const night of nights) weekdays[(new Date(`${night}T12:00:00`).getDay() + 6) % 7]! += 1;

  const buckets: { start: number; count: number }[] = [];
  let cursor = bucketStart(options.from, options.bucket);
  while (cursor < options.to) {
    const start = cursor;
    const next = bucketStart(start, options.bucket, 1);
    buckets.push({ start, count: picked.filter((d) => d.consumedAt >= start && d.consumedAt < next).length });
    cursor = next;
  }

  const kinds = new Map<string, { kind: DrinkKind; name?: string; count: number }>();
  for (const d of picked) {
    const key = d.kind === "custom" ? `custom:${d.name ?? ""}` : d.kind;
    const entry = kinds.get(key) ?? { kind: d.kind, ...(d.name ? { name: d.name } : {}), count: 0 };
    entry.count += 1;
    kinds.set(key, entry);
  }
  const grams = picked.reduce((sum, d) => sum + ethanolGrams(d.volumeMl, d.abv), 0);
  const alcoholicPicked = picked.filter((d) => d.abv > 0).length;
  return {
    nights: nights.size,
    drinks: picked.length,
    grams: Math.round(grams),
    perNight: nights.size ? Math.round((alcoholicPicked / nights.size) * 10) / 10 : 0,
    water: waterIn,
    byFamily,
    weekdays,
    buckets,
    topKinds: [...kinds.values()].sort((a, b) => b.count - a.count).slice(0, 5),
  };
}

/**
 * Profil board, "Mes stats": nights out per week over the last `weeks` weeks, oldest first, for
 * the year heatmap. A night counts once, whatever was drunk, party or not (outside a crew party we
 * trust the person). `crewNights` are the night keys the server says were with the crew; the others
 * are solo. Before the server has answered (null) every night counts as "crew": one neutral tint.
 */
export function nightsByWeek(
  drinks: readonly DrinkEntry[],
  to: number,
  dayBoundaryHour: number,
  crewNights: ReadonlySet<string> | null,
  weeks = 52,
): { crew: number[]; solo: number[] } {
  const evening = eveningOf(drinks, dayBoundaryHour);
  // Weeks as the calendar has them, this one last: a Friday and the next Tuesday are two squares.
  const starts = Array.from({ length: weeks }, (_, i) => bucketStart(to, "week", i + 1 - weeks));
  const from = starts[0]!;
  const seen = new Set<string>();
  const crew = new Array<number>(weeks).fill(0);
  const solo = new Array<number>(weeks).fill(0);
  for (const d of drinks) {
    if (d.abv <= 0 || d.consumedAt >= to) continue;
    const night = evening(d.consumedAt);
    const noon = new Date(`${night}T12:00:00`).getTime();
    if (noon < from || seen.has(night)) continue;
    seen.add(night);
    const week = starts.findLastIndex((start) => start <= noon);
    (crewNights === null || crewNights.has(night) ? crew : solo)[week]! += 1;
  }
  return { crew, solo };
}
