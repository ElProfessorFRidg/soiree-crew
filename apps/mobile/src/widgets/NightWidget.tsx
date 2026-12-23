import AsyncStorage from "@react-native-async-storage/async-storage";
import { FlexWidget, TextWidget } from "react-native-android-widget";
import { estimateBac, type BodyProfile } from "@crew/bac";
import { palette } from "@crew/design-tokens";
import { breathRatio, countryRules, formatBacValue, type UiLanguage, type UserPreferences } from "@crew/units";
import { pourOf } from "@/drinks/pour";
import { createTranslator } from "@/i18n";
import { formatClock } from "@/i18n/format";
import { liveMood, moodColour } from "@/party/mood";
import type { DrinkEntry } from "@/sync/types";
import { readQueue } from "./queue";

// O-33 (Android): the home-screen widget. It runs in a headless task, outside the app, so it reads
// the persisted state straight from storage and computes the estimate itself, like the app does.

export const NIGHT_WIDGET = "Night";
/** Tokens are hex strings; the widget renderer wants them typed as such. */
const c = (hex: string) => hex as `#${string}`;
const STORE_KEY = "crew-app-v1";
/** useCrewData's storage key (server/crewData.ts). */
const CREW_DATA_KEY = "crew-data-v1";

interface Snapshot {
  title: string;
  line: string;
  /** O-19: shown under a figure, never without one. */
  notice?: string;
  water: string;
  pint: string;
  /** JOY-04: mood colour of the party going on, for the band at the top. */
  mood: string | null;
}

interface StoredState {
  drinks?: Pick<DrinkEntry, "id" | "presetId" | "kind" | "name" | "volumeMl" | "abv" | "consumedAt" | "withFood" | "food">[];
  drinkVenues?: Record<string, string>;
  hiddenRowDrinks?: string[];
  profile?: BodyProfile | null;
  preferences?: UserPreferences;
  lockScreenNumbers?: boolean;
}

/** JOY-04: the mood of the party going on now, from the cached party list, or null outside a party. */
async function readMood(now: number): Promise<string | null> {
  try {
    const stored = JSON.parse((await AsyncStorage.getItem(CREW_DATA_KEY)) ?? "{}") as { state?: { parties?: Parameters<typeof liveMood>[0] } };
    const mood = liveMood(stored.state?.parties ?? [], now);
    return mood ? moodColour(mood) : null;
  } catch {
    return null;
  }
}

export async function readSnapshot(now = Date.now()): Promise<Snapshot> {
  let state: StoredState = {};
  try {
    state = (JSON.parse((await AsyncStorage.getItem(STORE_KEY)) ?? "{}") as { state?: StoredState }).state ?? {};
  } catch {
    // Unreadable storage: the widget still shows its buttons.
  }
  const language = (state.preferences?.language ?? "fr") as UiLanguage;
  const i18n = createTranslator(language);
  const base = { title: i18n.t("widget.title"), water: i18n.t("widget.water"), pint: i18n.t("widget.pint"), mood: await readMood(now) };
  // Taps on the widget the app has not taken yet count too: one tap logs what the app would.
  const queue = await readQueue();
  const stored = state.drinks ?? [];
  const all = [...stored];
  const { preferences } = state;
  if (preferences) {
    queue.filter((t) => t.kind === "again").forEach((t, i) => {
      const { id: presetId, kind, name, volumeMl, abv } = pourOf({ now: t.at, drinks: all, venues: state.drinkVenues ?? {}, hidden: state.hiddenRowDrinks ?? [], venueId: null, houseAbv: null, driving: false, unitSystem: preferences.unitSystem, dayBoundaryHour: preferences.dayBoundaryHour, partyStartsAt: null });
      all.push({ id: `widget-${i}`, presetId, kind, ...(name ? { name } : {}), volumeMl, abv, consumedAt: t.at, withFood: false });
    });
  }
  const drinks = all.filter((d) => d.abv > 0);
  if (!state.profile || !state.preferences || !drinks.length) return { ...base, line: i18n.t("widget.zero") };
  const estimate = estimateBac(drinks, state.profile, now);
  if (estimate.bac <= 0 || estimate.backToZeroAt === null) return { ...base, line: i18n.t("widget.zero") };
  const back = formatClock(estimate.backToZeroAt, language, state.preferences.hourCycle);
  // QOL-27: no figure on the home screen unless the person asked for it.
  if (!state.lockScreenNumbers) return { ...base, line: i18n.t("widget.backAt", { time: back }) };
  const ratio = breathRatio(countryRules(state.preferences.legalCountry));
  const value = `${formatBacValue(estimate.bac, state.preferences.bacUnit, ratio, i18n.locale)} ${i18n.t(`units.${state.preferences.bacUnit}`)}`;
  return { ...base, line: i18n.t("widget.levelBack", { value, time: back }), notice: i18n.t("widget.notice") };
}

/** QOL-25: the tap is handled in the background task, the app does not open. */
function Button({ label, action, fill }: { label: string; action: "AGAIN" | "WATER"; fill: boolean }) {
  return (
    <FlexWidget
      clickAction={action}
      style={{
        flex: 1,
        height: 44,
        borderRadius: 14,
        backgroundColor: c(fill ? palette.accent.amber : palette.dark.surfaceRaised),
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <TextWidget text={label} style={{ fontSize: 15, fontWeight: "700", color: c(fill ? palette.accent.onAccent : palette.dark.text) }} />
    </FlexWidget>
  );
}

export function NightWidget({ snapshot }: { snapshot: Snapshot }) {
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      style={{ height: "match_parent", width: "match_parent", backgroundColor: c(palette.dark.bg), borderRadius: 22, padding: 14, flexDirection: "column", justifyContent: "space-between" }}
    >
      <FlexWidget style={{ flexDirection: "column" }}>
        {snapshot.mood ? <FlexWidget style={{ width: 36, height: 4, borderRadius: 2, marginBottom: 6, backgroundColor: c(snapshot.mood) }} /> : null}
        <TextWidget text={snapshot.title} style={{ fontSize: 13, color: c(palette.dark.textMuted) }} />
        <TextWidget text={snapshot.line} style={{ fontSize: 18, fontWeight: "700", color: c(palette.dark.text) }} maxLines={2} />
        {snapshot.notice ? <TextWidget text={snapshot.notice} style={{ fontSize: 11, color: c(palette.dark.textMuted) }} maxLines={2} /> : null}
      </FlexWidget>
      <FlexWidget style={{ flexDirection: "row", flexGap: 8, width: "match_parent" }}>
        <Button label={snapshot.pint} action="AGAIN" fill />
        <Button label={snapshot.water} action="WATER" fill={false} />
      </FlexWidget>
    </FlexWidget>
  );
}
