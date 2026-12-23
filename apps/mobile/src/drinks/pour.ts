import type { UnitSystem } from "@crew/units";
import { tonightOf } from "./evening";
import { drinkKey, rankRow, type DrinkIdentity } from "./myRow";
import { defaultPreset, presetFromEntry, presetsFor, withHousePint, type DrinkKind, type DrinkPreset } from "./presets";

interface Poured extends DrinkIdentity {
  id: string;
  kind: DrinkKind;
  consumedAt: number;
}

export interface PourContext {
  now: number;
  drinks: readonly Poured[];
  /** The bar each drink was logged at, when there was one. */
  venues: Readonly<Record<string, string>>;
  /** Drinks taken off my row: not mine to be offered again on a new evening. */
  hidden: readonly string[];
  venueId: string | null;
  houseAbv: number | null;
  /** I drive tonight: nothing with alcohol is one tap away. */
  driving: boolean;
  unitSystem: UnitSystem;
  dayBoundaryHour: number;
  partyStartsAt: number | null;
}

/** Months of nights, and still instant. */
const HISTORY = 400;

/**
 * What the big button logs, on the party screen, in a game, on the widget or from the app's icon
 * (QOL-01): the last drink of this evening again. An evening with nothing yet starts with what I
 * usually have at this hour, on this night, at this bar, and not with the last glass of the last one.
 */
export function pourOf(context: PourContext): DrinkPreset {
  const { now, unitSystem, driving } = context;
  const recent = context.drinks
    .filter((d) => d.consumedAt <= now && (!driving || d.abv === 0))
    .sort((a, b) => b.consumedAt - a.consumedAt)
    .slice(0, HISTORY);
  const tonight = tonightOf({ drinks: recent, water: [] }, now, context.dayBoundaryHour, context.partyStartsAt).drinks[0];
  const usual = () => {
    const [key] = rankRow(
      recent.map((d) => ({ key: drinkKey(d), consumedAt: d.consumedAt, venueId: context.venues[d.id] ?? null })),
      [],
      { now, venueId: context.venueId, hidden: new Set(context.hidden) },
      1,
    );
    return recent.find((d) => drinkKey(d) === key);
  };
  const like = tonight ?? usual();
  if (like) return withHousePint(presetFromEntry(like), context.houseAbv);
  if (driving) return presetsFor(unitSystem).find((p) => p.kind === "soft") ?? defaultPreset(unitSystem);
  return withHousePint(defaultPreset(unitSystem), context.houseAbv);
}
