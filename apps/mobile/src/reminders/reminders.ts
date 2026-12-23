import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { estimateBac, type BacEstimate, type DrinkIntake } from "@crew/bac";
import { afterQuietHours, breathRatio, countryRules, formatBacValue, runStart, type UserPreferences } from "@crew/units";
import { createTranslator, type Translator } from "@/i18n";
import { formatClock, formatDate, formatDuration } from "@/i18n/format";
import { variantKey } from "@/i18n/variants";
import { logsWater, tonightOf } from "@/drinks/evening";
import { useAppStore } from "@/state/store";
import { REMOTE_PUSH } from "@/notify/remote";
import { CLOSE_UNDO_MS } from "@/party/rules";
import { cancelOutingNudge } from "@/location/outing";
import { partyNow } from "./context";
import { limitWarningAt, nextWaterAt, nightOf, settledWater, waterDue, waterLine } from "./timing";

const MINUTE_MS = 60_000;
const WATER_ID = "water-reminder";
const LIMIT_ID = "limit-reminder";
const PEAK_ID = "peak-reminder";
const FOOD_ID = "food-reminder";
const PACE_ID = "pace-reminder";
const RIDE_ID = "ride-reminder";
const MORNING_ID = "morning-after";
/** Any two night notifications at least this far apart. */
const NIGHT_GAP_MS = 20 * MINUTE_MS;
/** "Eat something" once the night has gone on this long with nothing eaten. */
const FOOD_AFTER_MS = 2 * 60 * MINUTE_MS;
/** "You're going fast": this many drinks within this window. */
const PACE_DRINKS = 3;
const PACE_WINDOW_MS = 45 * MINUTE_MS;
/** "Plan your way home" at 1:30 at night, when the estimate is still at or over the driving limit then. */
const RIDE_HOUR = 1;
const RIDE_MINUTE = 30;
/** The morning after, at this hour (later when the quiet hours say so). */
const MORNING_HOUR = 10;
/**
 * A capful, a sip or a tasting (under about half a standard drink, 5 g of alcohol) still counts in
 * the estimate, but not as "a drink" in a streak or a fast pace.
 */
const FULL_DRINK_GRAMS = 5;
const fullDrink = (d: { volumeMl: number; abv: number }) => d.volumeMl * d.abv * 0.789 >= FULL_DRINK_GRAMS;

/** "Bien dormi ?" is for the morning after a real night: this many full drinks, or a party. */
const NIGHT_DRINKS = 3;
/** The latest the morning after waits for the estimate to be back to zero. */
const MORNING_LATEST_HOUR = 12;
/** The peak warning goes this long before the estimated peak. */
const PEAK_LEAD_MS = 10 * MINUTE_MS;
/** bac.md §2.5: a drink with no water since the previous one gets a reminder 20 min later. */
const WATER_AFTER_DRY_DRINK_MS = 20 * MINUTE_MS;

/** When a notification was shown, in ms: iOS gives seconds, Android milliseconds. */
export const shownAt = (date: number): number => (date < 1e11 ? date * 1000 : date);

const supported = Platform.OS === "ios" || Platform.OS === "android";

Notifications.setNotificationHandler({
  handleNotification: async (notification) => ({
    // The night notification updates quietly in the list, never as a banner. Crew notifications
    // (O-38) show as a toast inside the app instead, so the banner would say it twice.
    shouldShowBanner: notification.request.identifier !== "night-in-progress" && typeof notification.request.content.data?.k !== "string",
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

/**
 * Reminders never ask for the permission themselves: a system prompt in the middle of a party
 * comes out of nowhere. It is asked with an explanation, on the arrival notifications step or when
 * a reminder is switched on (askPermission). The answer is read each time, so a change in the
 * phone's settings counts at once.
 */
async function allowed(): Promise<boolean> {
  if (!supported) return false;
  return (await Notifications.getPermissionsAsync()).granted;
}

function intakes(): DrinkIntake[] {
  return useAppStore
    .getState()
    .drinks.filter((d) => d.abv > 0)
    .map((d) => ({ id: d.id, volumeMl: d.volumeMl, abv: d.abv, consumedAt: d.consumedAt, withFood: d.withFood, ...(d.food ? { food: d.food } : {}) }));
}

/** QOL-03: actions straight from the notification. */
export const WATER_CATEGORY = "water";
export const LOG_WATER_ACTION = "log-water";
/** QOL-30: every party reminder can be muted until the morning. */
export const MUTE_ACTION = "mute-until-morning";

let categoriesSet = false;
async function setCategories(): Promise<void> {
  if (categoriesSet || !supported) return;
  categoriesSet = true;
  const i18n = createTranslator(useAppStore.getState().preferences.language);
  await Notifications.setNotificationCategoryAsync(WATER_CATEGORY, [
    { identifier: LOG_WATER_ACTION, buttonTitle: i18n.t("reminders.waterDone"), options: { opensAppToForeground: true } },
    { identifier: MUTE_ACTION, buttonTitle: i18n.t("reminders.mute"), options: { opensAppToForeground: false } },
  ]).catch(() => undefined);
}

async function schedule(identifier: string, at: number, title: string, body: string, categoryIdentifier?: string, url?: string): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(identifier).catch(() => undefined);
  if (at <= Date.now()) return;
  if (categoryIdentifier) await setCategories();
  await Notifications.scheduleNotificationAsync({
    identifier,
    content: { title, body, ...(categoryIdentifier ? { categoryIdentifier } : {}), ...(url ? { data: { url } } : {}) },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at) },
  });
}

/**
 * Called after every drink and every glass of water. Keeps at most one pending
 * water reminder and one limit warning, and never fires once the estimate is
 * back to zero.
 */
const NIGHT_ID = "night-in-progress";
const NIGHT_CHANNEL = "night";

/**
 * HUB-02 on Android: one quiet, persistent notification for the night with the
 * estimate when it was computed and the back-to-zero time, which stays true as time passes.
 * Gone once the estimate is back to zero. iOS needs a Live Activity (native extension).
 */
async function updateNightNotification(estimate: BacEstimate, i18n: Translator, preferences: UserPreferences): Promise<void> {
  if (Platform.OS !== "android") return;
  if (estimate.bac <= 0 || estimate.backToZeroAt === null) {
    await Notifications.dismissNotificationAsync(NIGHT_ID).catch(() => undefined);
    return;
  }
  await Notifications.setNotificationChannelAsync(NIGHT_CHANNEL, {
    name: i18n.t("reminders.nightChannel"),
    importance: Notifications.AndroidImportance.LOW,
    sound: null,
    vibrationPattern: null,
    enableVibrate: false,
    showBadge: false,
    // QOL-27: on a locked phone the system shows the app name only.
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
  });
  const ratio = breathRatio(countryRules(preferences.legalCountry));
  const value = `${formatBacValue(estimate.bac, preferences.bacUnit, ratio, i18n.locale)} ${i18n.t(`units.${preferences.bacUnit}`)}`;
  // QOL-27: discreet by default, no figure anyone glancing at the phone could read.
  const numbers = useAppStore.getState().lockScreenNumbers;
  await Notifications.scheduleNotificationAsync({
    identifier: NIGHT_ID,
    content: {
      title: numbers ? i18n.t("reminders.nightTitle", { time: formatClock(estimate.at, preferences.language, preferences.hourCycle), value }) : i18n.t("reminders.nightChannel"),
      body: i18n.t("reminders.nightBody", { time: formatClock(estimate.backToZeroAt, preferences.language, preferences.hourCycle) }),
      sticky: true,
      autoDismiss: false,
      priority: Notifications.AndroidNotificationPriority.LOW,
    },
    trigger: { channelId: NIGHT_CHANNEL },
  });
}

/** Takes back what has not gone off yet; what was already shown still counts. */
async function cancelWaterReminder(now: number): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(WATER_ID).catch(() => undefined);
  const reminder = settledWater(useAppStore.getState().waterReminder, now);
  if (reminder !== useAppStore.getState().waterReminder || reminder.pendingAt !== null) useAppStore.setState({ waterReminder: { ...reminder, pendingAt: null } });
}

async function cancelLimitWarning(now: number): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(LIMIT_ID).catch(() => undefined);
  const { limitWarnedAt } = useAppStore.getState();
  if (limitWarnedAt !== null && limitWarnedAt > now) useAppStore.setState({ limitWarnedAt: null });
}

/** QOL-30: no reminder until the end of the night, the day boundary of tomorrow morning. */
export async function muteUntilMorning(): Promise<void> {
  const { dayBoundaryHour } = useAppStore.getState().preferences;
  const morning = new Date();
  if (morning.getHours() >= dayBoundaryHour) morning.setDate(morning.getDate() + 1);
  morning.setHours(dayBoundaryHour, 0, 0, 0);
  useAppStore.setState({ remindersMutedUntil: morning.getTime() });
  await cancelNightNudges();
}

/** Everything that speaks during the night, taken back; the morning after stays. */
async function cancelNightNudges(): Promise<void> {
  await cancelWaterReminder(Date.now());
  await cancelLimitWarning(Date.now());
  for (const id of [PEAK_ID, FOOD_ID, PACE_ID, RIDE_ID]) await Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined);
}

/**
 * No night going on (nothing drunk, drinks deleted, back to zero, data or profile erased): no
 * water nudge, no limit warning, no night notification, pending or already in the list.
 */
async function clearNightReminders(): Promise<void> {
  for (const id of [WATER_ID, LIMIT_ID, PEAK_ID, FOOD_ID, PACE_ID, RIDE_ID]) {
    await Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined);
    await Notifications.dismissNotificationAsync(id).catch(() => undefined);
  }
  await Notifications.dismissNotificationAsync(NIGHT_ID).catch(() => undefined);
  await cancelWaterReminder(Date.now());
  await cancelLimitWarning(Date.now());
  // The next night gets its own peak warning and its own extras.
  const { peakWarnedAt, nightNudgesAt, drinks } = useAppStore.getState();
  if (peakWarnedAt !== null) useAppStore.setState({ peakWarnedAt: null });
  const recent = drinks.some((d) => d.abv > 0 && d.consumedAt > Date.now() - 18 * 60 * MINUTE_MS);
  if (Object.keys(nightNudgesAt).length) useAppStore.setState({ nightNudgesAt: recent && nightNudgesAt.morning ? { morning: nightNudgesAt.morning } : {} });
  // The morning after stays scheduled after the night, unless the drinks are gone.
  if (!recent) await Notifications.cancelScheduledNotificationAsync(MORNING_ID).catch(() => undefined);
}

/**
 * A funny "you are about to peak" line shortly before the estimated peak. One per night: once it
 * went off, later drinks of the same night do not bring it back (clearNightReminders resets it).
 */
async function schedulePeakWarning(estimate: BacEstimate, i18n: Translator, preferences: UserPreferences, now: number): Promise<void> {
  const { peakWarnedAt } = useAppStore.getState();
  if (peakWarnedAt !== null && peakWarnedAt <= now) return;
  const peak = estimate.peak;
  const at = peak ? peak.at - PEAK_LEAD_MS : 0;
  if (!peak || at <= now + MINUTE_MS) {
    if (peakWarnedAt !== null) {
      await Notifications.cancelScheduledNotificationAsync(PEAK_ID).catch(() => undefined);
      useAppStore.setState({ peakWarnedAt: null });
    }
    return;
  }
  const time = formatClock(peak.at, preferences.language, preferences.hourCycle);
  const body = i18n.t(variantKey("reminders.peakBody", nightOf(now)), { time });
  await schedule(PEAK_ID, at, i18n.t("reminders.peakTitle"), body, WATER_CATEGORY);
  useAppStore.setState({ peakWarnedAt: at });
}

/** The first free moment from `at` on, at least NIGHT_GAP_MS away from every time in `taken`. */
function spaced(at: number, taken: readonly number[]): number {
  let next = at;
  for (let guard = 0; guard < 10; guard++) {
    const clash = taken.find((t) => Math.abs(t - next) < NIGHT_GAP_MS);
    if (clash === undefined) return next;
    next = clash + NIGHT_GAP_MS;
  }
  return next;
}

type Extra = "food" | "pace" | "ride";

/**
 * Food, pace and the way home: one of each per night, only while the night goes on (cleared with
 * the others), never closer than 20 min to another night notification. They speak during the
 * night itself, so the quiet hours do not hold them; the mute until morning does.
 */
async function scheduleNightExtras(estimate: BacEstimate, i18n: Translator, preferences: UserPreferences, now: number, taken: number[]): Promise<void> {
  const { drinks, nightNudges, nightNudgesAt } = useAppStore.getState();
  const backToZero = estimate.backToZeroAt;
  if (backToZero === null) return;
  // The drinks of the moment: a glass of wine at lunch says nothing of an evening that starts at ten.
  const alcohol = drinks.filter((d) => d.abv > 0 && d.consumedAt <= now);
  const from = runStart(alcohol.map((d) => d.consumedAt), now);
  const tonight = from === null ? [] : alcohol.filter((d) => d.consumedAt >= from).sort((a, b) => a.consumedAt - b.consumedAt);
  const first = tonight[0];
  if (!first) return;
  const done = (kind: Extra) => {
    const at = nightNudgesAt[kind];
    return at !== undefined && at <= now && nightOf(at) === nightOf(now);
  };
  const plan = async (kind: Extra, id: string, wanted: number | null, title: string, body: string, url: string) => {
    if (!nightNudges[kind] || done(kind) || wanted === null) {
      if (!done(kind)) await Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined);
      return;
    }
    const at = spaced(Math.max(wanted, now + MINUTE_MS), taken);
    if (at >= backToZero) return Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined);
    await Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined);
    await Notifications.scheduleNotificationAsync({
      identifier: id,
      content: { title, body, data: { url } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at) },
    }).catch(() => undefined);
    taken.push(at);
    useAppStore.setState((s) => ({ nightNudgesAt: { ...s.nightNudgesAt, [kind]: at } }));
  };

  // Food: two hours in and nothing eaten with any drink of the night.
  const ate = tonight.some((d) => d.withFood);
  await plan("food", FOOD_ID, ate ? null : first.consumedAt + FOOD_AFTER_MS, i18n.t("reminders.foodTitle"), i18n.t(variantKey("reminders.foodBody", nightOf(now))), "/(tabs)");

  // Pace: three drinks within 45 min, the last one just now. Capfuls and sips do not count.
  const last = tonight.filter(fullDrink).slice(-PACE_DRINKS);
  const fast = last.length === PACE_DRINKS && last[PACE_DRINKS - 1]!.consumedAt - last[0]!.consumedAt <= PACE_WINDOW_MS && last[PACE_DRINKS - 1]!.consumedAt > now - 15 * MINUTE_MS;
  await plan("pace", PACE_ID, fast ? now + MINUTE_MS : null, i18n.t("reminders.paceTitle"), i18n.t(variantKey("reminders.paceBody", nightOf(now))), "/curve");

  // The way home: 1:30 at night, when the estimate then is still at or over the driving limit.
  const ride = new Date(first.consumedAt);
  ride.setHours(RIDE_HOUR, RIDE_MINUTE, 0, 0);
  if (ride.getTime() <= first.consumedAt) ride.setDate(ride.getDate() + 1);
  const rideAt = Math.max(ride.getTime(), now + MINUTE_MS);
  const { profile } = useAppStore.getState();
  const limit = countryRules(preferences.legalCountry).limitBlood || 0.2;
  const high = profile ? estimateBac(intakes(), profile, rideAt).bac >= limit : false;
  const stillNight = new Date(rideAt).getHours() < 5;
  // Someone who already said they were home needs no way home, even with one more glass on the sofa.
  const party = partyNow();
  const home = party?.homeSafeAt != null;
  await plan("ride", RIDE_ID, high && stillNight && !home ? rideAt : null, i18n.t("reminders.rideTitle"), i18n.t(variantKey("reminders.rideBody", nightOf(now))), party ? `/home?id=${party.id}` : "/(tabs)");

  // The morning after: the next morning at a decent hour, opening the morning screen.
  // One beer after work is not a night to wake up from. Without a party there is no recap to promise.
  if (nightNudges.morning && (tonight.filter(fullDrink).length >= NIGHT_DRINKS || party !== null)) {
    const morning = new Date(now);
    if (morning.getHours() >= MORNING_HOUR) morning.setDate(morning.getDate() + 1);
    const latest = new Date(morning).setHours(MORNING_LATEST_HOUR, 0, 0, 0);
    morning.setHours(MORNING_HOUR, 0, 0, 0);
    const at = afterQuietHours(Math.min(Math.max(morning.getTime(), backToZero), latest), preferences.quietFromHour, preferences.quietToHour);
    await schedule(MORNING_ID, at, i18n.t("reminders.morningTitle"), i18n.t(variantKey(party ? "reminders.morningBody" : "reminders.morningSolo", nightOf(now))), undefined, party ? `/morning?id=${party.id}` : "/morning");
    useAppStore.setState((s) => ({ nightNudgesAt: { ...s.nightNudgesAt, morning: at } }));
  } else {
    await Notifications.cancelScheduledNotificationAsync(MORNING_ID).catch(() => undefined);
  }
}

/** Another account, or none: nothing scheduled or shown for the previous person stays on this phone. */
export async function cancelEveryNotification(): Promise<void> {
  stopsPlanned = "";
  if (!supported) return;
  await Promise.allSettled([Notifications.cancelAllScheduledNotificationsAsync(), Notifications.dismissAllNotificationsAsync(), Notifications.setBadgeCountAsync(0)]);
}

export async function refreshReminders(): Promise<void> {
  if (!supported) return;
  const { profile, preferences, drinks, water, remindersMutedUntil } = useAppStore.getState();
  const now = Date.now();
  const estimate = profile ? estimateBac(intakes(), profile, now) : null;
  if (!profile || !estimate || estimate.bac <= 0 || estimate.backToZeroAt === null) return clearNightReminders();
  // Something is drunk: the night is launched, the "it has started" nudges are pointless.
  await cancelStale(LAUNCH_PREFIX, new Set());
  await cancelOutingNudge();
  if (remindersMutedUntil !== null && remindersMutedUntil > now) return;
  const i18n = createTranslator(preferences.language);

  if (!(await allowed())) return;

  await updateNightNotification(estimate, i18n, preferences).catch(() => undefined);

  const party = partyNow();
  // Home, and nothing drunk since: nobody needs a nudge in bed, only the morning after is left.
  const home = party?.homeSafeAt ?? null;
  if (home !== null && !drinks.some((d) => d.abv > 0 && d.consumedAt > home)) return cancelNightNudges();

  // Water (O-27).
  const interval = preferences.waterReminderMinutes;
  /** Times of the night notifications scheduled in this pass, to keep them apart. */
  const taken: number[] = [];
  const backToZero = estimate.backToZeroAt;
  if (interval === null || backToZero === null) {
    await cancelWaterReminder(now);
  } else {
    // Tonight's glasses only: the evenings before have nothing to do with this one.
    const { dayBoundaryHour } = preferences;
    const tonight = tonightOf({ drinks, water }, now, dayBoundaryHour, party?.liveSince ?? null);
    const alcohol = tonight.drinks.filter((d) => d.abv > 0 && d.consumedAt <= now);
    const waterTonight = tonight.water.map((w) => w.at);
    const due = waterDue({ drinks: alcohol.map((d) => d.consumedAt), water: waterTonight }, interval * MINUTE_MS, WATER_AFTER_DRY_DRINK_MS, now);
    // A glass of water since the last reminder: it was heard, the next ones start over.
    const settled = settledWater(useAppStore.getState().waterReminder, now);
    const heard = settled.shownAt !== null && waterTonight.some((at) => at >= settled.shownAt!);
    const waterReminder = heard ? { ...settled, ignored: 0 } : settled;
    const at = due === null ? null : nextWaterAt(due, waterReminder, now);
    if (at !== null && at < backToZero) {
      const line = waterLine({ drinks: alcohol.filter(fullDrink).map((d) => d.consumedAt), water: waterTonight }, logsWater({ drinks, water }, now, dayBoundaryHour), at);
      const values: Record<string, string | number> = line.base === "reminders.waterStreak" ? { count: line.count } : line.base === "reminders.waterSince" ? { time: formatDuration(line.sinceMs, preferences.language) } : {};
      const body = i18n.t(variantKey(line.base, String(at)), values);
      await schedule(WATER_ID, at, i18n.t("reminders.waterTitle"), body, WATER_CATEGORY);
      useAppStore.setState({ waterReminder: { ...waterReminder, pendingAt: at } });
      taken.push(at);
    } else {
      await cancelWaterReminder(now);
    }
  }

  await schedulePeakWarning(estimate, i18n, preferences, now);
  const { peakWarnedAt } = useAppStore.getState();
  if (peakWarnedAt !== null && peakWarnedAt > now) taken.push(peakWarnedAt);
  await scheduleNightExtras(estimate, i18n, preferences, now, taken).catch(() => undefined);

  // Personal limit (O-26): one warning before the estimate reaches it, not every drink.
  const limit = preferences.personalLimit;
  const { limitWarnedAt } = useAppStore.getState();
  const warnAt = limit === null || !preferences.warnNearLimit ? null : limitWarningAt(estimate.peak, limit, limitWarnedAt, now);
  if (warnAt === null || !estimate.peak) return cancelLimitWarning(now);
  const time = formatClock(estimate.peak.at, preferences.language, preferences.hourCycle);
  await schedule(LIMIT_ID, warnAt, i18n.t("reminders.limitTitle"), i18n.t(variantKey("reminders.limitBody", nightOf(now)), { time }), WATER_CATEGORY);
  useAppStore.setState({ limitWarnedAt: warnAt });
}

/** At the moment a drink is logged: does it take the night over the personal limit? */
export function crossesPersonalLimit(): { crosses: boolean; at: number | null } {
  const { profile, preferences } = useAppStore.getState();
  const limit = preferences.personalLimit;
  if (!profile || limit === null || !preferences.warnNearLimit) return { crosses: false, at: null };
  const now = Date.now();
  const estimate = estimateBac(intakes(), profile, now);
  // A drink logged late may have its peak behind it: nothing left to warn about.
  if (!estimate.peak || estimate.peak.bac < limit || estimate.peak.at <= now) return { crosses: false, at: null };
  return { crosses: true, at: estimate.peak.at };
}

/** N-06: a party I said yes to is announced this long before it starts. */
const PARTY_LEAD_MS = 60 * MINUTE_MS;
const PARTY_PREFIX = "party-soon-";
/** N-43: long enough to finish a glass and find a coat. */
const STOP_LEAD_MS = 15 * MINUTE_MS;
const STOP_PREFIX = "stop-";
/** A party I said yes to that started without me opening it or logging a drink gets a nudge. */
const LAUNCH_AFTER_MS = 30 * MINUTE_MS;
const LAUNCH_PREFIX = "party-launch-";
const COMEBACK_ID = "comeback";
/** The comeback nudge waits this many days without the app being opened. */
const COMEBACK_AFTER_DAYS = 4;
const COMEBACK_HOUR = 19;
/** QOL-21: a crew mate's birthday is announced this many days before, early evening. */
const BIRTHDAY_LEAD_DAYS = 3;
const BIRTHDAY_HOUR = 18;
const BIRTHDAY_PREFIX = "birthday-";

/** A party's own name, else its mood: a sentence never carries an empty name. */
const partyName = (party: { name: string; mood: string }, i18n: Translator) => party.name || i18n.t(`newParty.moods.${party.mood}` as "newParty.moods.party");

async function cancelStale(prefix: string, keep: ReadonlySet<string>): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
  for (const n of scheduled) {
    if (n.identifier.startsWith(prefix) && !keep.has(n.identifier)) await Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => undefined);
  }
}

/** What the reminders below were last set for: the plan is read every few seconds and rarely changes. */
let stopsPlanned = "";

/** N-43: each stop still to come is announced a little before, on this phone alone. A stop that moves takes its reminder along. */
export async function scheduleStopReminders(stops: readonly { id: string; partyId: string; name: string; at: number }[]): Promise<void> {
  if (!supported) return;
  const { preferences, partyReminderOn, remindersMutedUntil } = useAppStore.getState();
  const now = Date.now();
  const ahead = stops.filter((s) => {
    const at = s.at - STOP_LEAD_MS;
    return partyReminderOn && at > now && !(remindersMutedUntil !== null && remindersMutedUntil > at);
  });
  const plan = JSON.stringify([preferences.language, preferences.hourCycle, ahead]);
  if (plan === stopsPlanned) return;
  stopsPlanned = plan;
  await cancelStale(STOP_PREFIX, new Set(ahead.map((s) => `${STOP_PREFIX}${s.id}`)));
  if (!ahead.length) return;
  if (!(await allowed())) {
    // Allowed later tonight, they are set then.
    stopsPlanned = "";
    return;
  }
  const i18n = createTranslator(preferences.language);
  for (const s of ahead)
    await schedule(`${STOP_PREFIX}${s.id}`, s.at - STOP_LEAD_MS, i18n.t("night.plan.reminder", { time: formatClock(s.at, preferences.language, preferences.hourCycle) }), s.name, undefined, `/plan?partyId=${s.partyId}`).catch(() => undefined);
}

/**
 * N-06: one local notification an hour before each party I said yes to. Saying no, or the
 * party being cancelled or closed, takes its reminder away. Local only: no push involved.
 */
export async function schedulePartyReminders(
  parties: readonly { id: string; name: string; mood: string; crewName: string; place?: string; guest?: { invitedBy: string | null }; startsAt: number; closedAt: number | null; myResponse: string }[],
): Promise<void> {
  if (!supported) return;
  const now = Date.now();
  const upcoming = parties.filter((p) => useAppStore.getState().partyReminderOn && p.myResponse === "going" && p.closedAt === null && p.startsAt - PARTY_LEAD_MS > now);
  const keep = new Set(upcoming.map((p) => `${PARTY_PREFIX}${p.id}`));
  await cancelStale(PARTY_PREFIX, keep);
  const { preferences, nudgesOn, launchedParties, drinks, remindersMutedUntil } = useAppStore.getState();
  // "It has started, launch it": never in the quiet hours, never once I opened it or drank something.
  const launches = parties.filter((p) => {
    const at = p.startsAt + LAUNCH_AFTER_MS;
    return (
      nudgesOn &&
      p.myResponse === "going" &&
      p.closedAt === null &&
      at > now &&
      !launchedParties.includes(p.id) &&
      !drinks.some((d) => d.consumedAt >= p.startsAt - LAUNCH_AFTER_MS) &&
      afterQuietHours(at, preferences.quietFromHour, preferences.quietToHour) === at &&
      !(remindersMutedUntil !== null && remindersMutedUntil > at)
    );
  });
  await cancelStale(LAUNCH_PREFIX, new Set(launches.map((p) => `${LAUNCH_PREFIX}${p.id}`)));
  if ((!upcoming.length && !launches.length) || !(await allowed())) return;
  const i18n = createTranslator(preferences.language);
  for (const p of launches) {
    const name = partyName(p, i18n);
    await Notifications.scheduleNotificationAsync({
      identifier: `${LAUNCH_PREFIX}${p.id}`,
      content: { title: i18n.t("reminders.launchTitle", { party: name }), body: i18n.t(variantKey("reminders.launchBody", p.id)), data: { url: `/live?id=${p.id}` } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(p.startsAt + LAUNCH_AFTER_MS) },
    }).catch(() => undefined);
  }
  for (const p of upcoming) {
    const name = partyName(p, i18n);
    const time = formatClock(p.startsAt, preferences.language, preferences.hourCycle);
    // A guest from another crew does not know its name: whoever invited them stands in for it.
    const crew = p.crewName || p.guest?.invitedBy;
    await Notifications.scheduleNotificationAsync({
      identifier: `${PARTY_PREFIX}${p.id}`,
      content: { title: i18n.t("reminders.partySoonTitle", { party: name, time }), body: p.place ? i18n.t("reminders.partySoonPlace", { place: p.place }) : crew ? i18n.t(variantKey("reminders.partySoonBody", p.id), { crew }) : i18n.t("reminders.partySoonAlone"), data: { url: `/live?id=${p.id}` } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(p.startsAt - PARTY_LEAD_MS) },
    }).catch(() => undefined);
  }
}

/**
 * QOL-21: crew mates' birthdays, a few days before at 6 pm (or as soon as the quiet hours end
 * when that moment has passed). Once per birthday; the tap opens a party already filled in.
 * `planned`: a crew has its party, so nobody is asked to plan it any more.
 */
export async function scheduleBirthdayReminders(birthdays: readonly { userId: string; name: string; date: string; crewId: string; planned?: boolean }[]): Promise<void> {
  if (!supported) return;
  const planned = new Set(birthdays.filter((b) => b.planned).map((b) => `${b.userId}-${b.date}`));
  for (const id of planned) await Notifications.cancelScheduledNotificationAsync(`${BIRTHDAY_PREFIX}${id}`).catch(() => undefined);
  const { preferences, birthdayNotified } = useAppStore.getState();
  const seen = new Set<string>();
  const fresh = birthdays.filter((b) => {
    const key = `${b.userId}:${b.date}`;
    if (seen.has(key) || birthdayNotified.includes(key) || planned.has(`${b.userId}-${b.date}`)) return false;
    seen.add(key);
    return true;
  });
  if (!fresh.length || !(await allowed())) return;
  const i18n = createTranslator(preferences.language);
  const now = Date.now();
  for (const b of fresh) {
    const [y, m, d] = b.date.split("-").map(Number) as [number, number, number];
    const day = new Date(y, m - 1, d);
    const lead = new Date(y, m - 1, d - BIRTHDAY_LEAD_DAYS, BIRTHDAY_HOUR).getTime();
    // Already inside the window: the next decent moment, unless the day itself is over.
    const at = lead > now ? lead : afterQuietHours(now + MINUTE_MS, preferences.quietFromHour, preferences.quietToHour);
    if (at >= new Date(y, m - 1, d + 1).getTime()) continue;
    const when = formatDate(day, i18n, { weekday: "long", day: "numeric", month: "long" });
    const partyName = i18n.t("radar.birthdayPartyName", { name: b.name });
    const url = `/new-party?crewId=${encodeURIComponent(b.crewId)}&mood=birthday&date=${b.date}&name=${encodeURIComponent(partyName)}`;
    await Notifications.scheduleNotificationAsync({
      identifier: `${BIRTHDAY_PREFIX}${b.userId}-${b.date}`,
      content: { title: i18n.t("radar.birthdayOn", { name: b.name, date: when }), body: i18n.t(variantKey("reminders.birthdayBody", `${b.userId}:${b.date}`)), data: { url } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at) },
    }).catch(() => undefined);
  }
  useAppStore.setState({ birthdayNotified: [...birthdayNotified, ...seen].slice(-60) });
}

const homeCheckId = (partyId: string) => `home-check-${partyId}`;
const recapId = (partyId: string) => `recap-${partyId}`;

/**
 * N-25: when the night I am at ends, the phone asks whether I am home, even with the app closed.
 * Scheduled again whenever the party is read, so a new end time moves it. With push, the server asks.
 */
export async function scheduleHomeCheck(party: { id: string; name: string; mood: string; endsAt: number }): Promise<void> {
  if (REMOTE_PUSH) return cancelHomeCheck(party.id);
  if (!supported || !(await allowed())) return;
  const i18n = createTranslator(useAppStore.getState().preferences.language);
  await Notifications.cancelScheduledNotificationAsync(homeCheckId(party.id)).catch(() => undefined);
  await Notifications.scheduleNotificationAsync({
    identifier: homeCheckId(party.id),
    content: { title: i18n.t("homeCheck.notifTitle"), body: i18n.t(variantKey("homeCheck.notifBody", party.id), { party: partyName(party, i18n) }), data: { url: "/(tabs)" } },
    trigger: party.endsAt <= Date.now() + MINUTE_MS ? null : { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(party.endsAt) },
  });
}

/** Home already: the question would be noise. */
export async function cancelHomeCheck(partyId: string): Promise<void> {
  if (!supported) return;
  await Notifications.cancelScheduledNotificationAsync(homeCheckId(partyId)).catch(() => undefined);
  await Notifications.dismissNotificationAsync(homeCheckId(partyId)).catch(() => undefined);
}

/** O-41: "the recap is ready" once a party is closed for good, at a decent hour. Once per party. */
export async function notifyRecapReady(party: { id: string; name: string; mood: string; closedAt: number | null }): Promise<void> {
  const { recapNotified, preferences } = useAppStore.getState();
  if (recapNotified.includes(party.id)) return;
  useAppStore.setState({ recapNotified: [...recapNotified, party.id].slice(-40) });
  // With push, the server sends it (O-38); without, this local one still waits out the quiet hours.
  if (REMOTE_PUSH || !preferences.notifyRecap || !(await allowed())) return;
  const i18n = createTranslator(preferences.language);
  const at = afterQuietHours(Math.max(Date.now(), (party.closedAt ?? 0) + CLOSE_UNDO_MS), preferences.quietFromHour, preferences.quietToHour);
  await Notifications.scheduleNotificationAsync({
    identifier: recapId(party.id),
    content: { title: i18n.t("recap.notifTitle"), body: i18n.t(variantKey("recap.notifBody", party.id), { party: partyName(party, i18n) }), data: { url: `/recap?id=${party.id}` } },
    trigger: at <= Date.now() + MINUTE_MS ? null : { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at) },
  });
}

/** O-40: the party goes on after all. Its recap comes once it ends again. */
export async function takeBackRecap(partyId: string): Promise<void> {
  const { recapNotified } = useAppStore.getState();
  if (!recapNotified.includes(partyId)) return;
  useAppStore.setState({ recapNotified: recapNotified.filter((id) => id !== partyId) });
  if (!supported) return;
  await Notifications.cancelScheduledNotificationAsync(recapId(partyId)).catch(() => undefined);
  await Notifications.dismissNotificationAsync(recapId(partyId)).catch(() => undefined);
}

/** The live screen of a party was opened: its "it has started" nudge is no longer needed. */
export async function markPartyLaunched(partyId: string): Promise<void> {
  const { launchedParties } = useAppStore.getState();
  if (!launchedParties.includes(partyId)) useAppStore.setState({ launchedParties: [...launchedParties, partyId].slice(-40) });
  if (!supported) return;
  await Notifications.cancelScheduledNotificationAsync(`${LAUNCH_PREFIX}${partyId}`).catch(() => undefined);
}

/**
 * The weekend comeback nudge: the first Friday or Saturday 7 pm a few days away at least. Every
 * time the app is used it moves further, so it only goes off after days without opening the app.
 */
export async function scheduleComeback(): Promise<void> {
  if (!supported) return;
  await Notifications.cancelScheduledNotificationAsync(COMEBACK_ID).catch(() => undefined);
  const { preferences, nudgesOn } = useAppStore.getState();
  if (!nudgesOn || !(await allowed())) return;
  const day = new Date();
  day.setDate(day.getDate() + COMEBACK_AFTER_DAYS);
  day.setHours(COMEBACK_HOUR, 0, 0, 0);
  while (day.getDay() !== 5 && day.getDay() !== 6) day.setDate(day.getDate() + 1);
  const at = day.getTime();
  if (afterQuietHours(at, preferences.quietFromHour, preferences.quietToHour) !== at) return;
  const i18n = createTranslator(preferences.language);
  await Notifications.scheduleNotificationAsync({
    identifier: COMEBACK_ID,
    content: { title: i18n.t("reminders.comebackTitle"), body: i18n.t(variantKey("reminders.comebackBody", String(at))), data: { url: "/(tabs)" } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: day },
  }).catch(() => undefined);
}
