import { AppState, Platform } from "react-native";
import { endPushActivity, listPushActivities, observeActivityTokens, observeStartTokens, startPushActivity, updatePushActivity } from "../../modules/crew-activity-tokens";
import { api } from "@/server/api";
import { BacSimulation, distributionVolume, estimateBac, estimateDriving } from "@crew/bac";
import { avatarColor, themes } from "@crew/design-tokens";
import { bacFractionDigits, breathRatio, convertBac, countryRules, drivingLimit, formatBacValue } from "@crew/units";
import { bacColor } from "@/drinks/display";
import { lastEveningOf, tonightOf } from "@/drinks/evening";
import { createTranslator, type Translator } from "@/i18n";
import { formatClock } from "@/i18n/format";
import { moodColour } from "@/party/mood";
import { useCrewData, type LiveParty, type Party } from "@/server/crewData";
import { useSession } from "@/server/session";
import { useAppStore } from "@/state/store";
import { initials } from "@/ui/Avatar";

// HUB-02 on iOS: the night on the lock screen and in the Dynamic Island, drawn by our own SwiftUI
// view (native/live-activity). Alone it shows the figure, glasses and the way back to zero; with
// the crew at a party it shows who is there and the alerts first. The countdowns are drawn by iOS
// from the dates, so they stay right with the app closed; the figure carries the time it was worked
// out. QOL-27: discreet by default, no figure and no name unless figures on the lock screen are on.

type LiveActivityModule = typeof import("expo-live-activity");

let module: LiveActivityModule | null | undefined;
function live(): LiveActivityModule | null {
  if (module !== undefined) return module;
  try {
    // Loaded on iOS only: the module has no Android or web side.
    module = Platform.OS === "ios" ? (require("expo-live-activity") as LiveActivityModule) : null;
  } catch {
    module = null;
  }
  return module;
}

/** What the Swift view decodes from the activity's subtitle. Every string is already translated. */
export interface NightPayload {
  mode: "solo" | "party";
  show: boolean;
  accent: string;
  startAt: number | null;
  zeroAt: number | null;
  limitFrac: number | null;
  bac: string | null;
  /** Precomputed local estimates, no network or personal profile in the widget. */
  bacForecast?: { start: number; step: number; values: number[]; digits: number; separator: string };
  /** When this snapshot was computed; never mistake a cached number for a fresh reading. */
  generatedAt?: number;
  unit: string | null;
  bacColor: string | null;
  stamp: string;
  status: string | null;
  drinksN: number;
  waterN: number;
  drinks: string;
  water: string;
  under: string | null;
  /** Driving as on the party screen: "not before" a time (O-87 floor), too close, or under the limit. */
  drive: { label: string; value: string; short: string; tone: "danger" | "amber" | "ok" } | null;
  zeroLabel: string | null;
  /** Back-to-zero as a clock time ("22 h 11"), shown big when the figure is hidden. */
  zeroClock: string | null;
  backToZero: string;
  lastAt: number | null;
  last: string;
  /** The last glass as a clock time: fixed text, worded by the app, not iOS's "1 hr, 2 min". */
  lastClock: string | null;
  zeroIn: string;
  tonight: string;
  estimate: string;
  party: {
    name: string;
    venue: string | null;
    here: string;
    hereN: number;
    home: string | null;
    people: { i: string; c: string }[];
    more: number;
    alert: string | null;
    endsAt: number;
    ends: string;
    url: string;
  } | null;
  actions: { again: string; water: string; sos: string; home: string | null };
}

function driveOf(driving: ReturnType<typeof estimateDriving> | null, now: number, i18n: Translator, clock: (at: number) => string): NightPayload["drive"] {
  if (!driving) return null;
  const label = i18n.t("party.driving");
  const later = driving.underLimitAt !== null && driving.underLimitAt > now ? driving.underLimitAt : null;
  if (driving.tooCloseToCall) return { label, value: i18n.t("party.tooClose"), short: i18n.t("party.tooClose"), tone: "amber" };
  if (later) return { label, value: `${i18n.t("party.notBefore")} ${clock(later)}`, short: clock(later), tone: "danger" };
  return { label, value: i18n.t("liveActivity.underLimit"), short: i18n.t("liveActivity.underLimit"), tone: "ok" };
}

/** Compact offline forecast: 2-minute samples, integer milli-g/L, no repeated timestamps. */
function showForecast(
  profile: Parameters<typeof distributionVolume>[0] | null,
  intakes: ConstructorParameters<typeof BacSimulation>[0],
  now: number,
  zeroAt: number | null,
  unit: Parameters<typeof convertBac>[1],
  ratio: number,
  locale: string,
): { start: number; step: number; values: number[]; digits: number; separator: string } | undefined {
  if (!profile || !intakes.length || zeroAt === null) return undefined;
  const step = 120_000;
  const digits = bacFractionDigits(unit);
  const separator = (1.1).toLocaleString(locale).replace(/\d/g, "").trim() || ".";
  const sim = new BacSimulation(intakes, distributionVolume(profile), now);
  const count = Math.min(361, Math.max(1, Math.ceil((zeroAt - now) / step) + 1));
  return {
    start: now,
    step,
    digits,
    separator,
    values: Array.from({ length: count }, (_, i) => {
      const bac = sim.bacAt(Math.min(zeroAt, now + i * step));
      return Math.round(convertBac(bac < 0.005 ? 0 : bac, unit, ratio) * 10 ** digits);
    }),
  };
}

const FACES = 4;

/** The alert the crew would want first: someone very high, unwell, then gone quiet (O-88, N-36, N-29). */
function partyAlert(members: LiveParty["members"], me: string | null, i18n: Translator, show: boolean, dangerBac: number): string | null {
  const others = members.filter((m) => m.userId !== me && m.response === "going" && m.homeSafeAt === null);
  const danger = others.find((m) => m.bac !== null && m.bac >= dangerBac);
  const unwell = others.find((m) => m.unwellAt);
  const quiet = others.find((m) => m.quiet);
  const who = danger ?? unwell ?? quiet;
  if (!who) return null;
  if (!show) return i18n.t("liveActivity.alertDiscreet");
  if (who === danger) return i18n.t("liveActivity.danger", { name: who.displayName });
  if (who === unwell) return i18n.t("liveActivity.unwell", { name: who.displayName });
  return i18n.t("liveActivity.quiet", { name: who.displayName });
}

export function buildNightPayload(input: {
  now: number;
  party: Party | null;
  live: LiveParty | null;
  me: string | null;
}): NightPayload | null {
  const { now, party, live: partyLive, me } = input;
  const { profile, drinks, water, preferences, lockScreenNumbers } = useAppStore.getState();
  const i18n = createTranslator(preferences.language);
  const clock = (at: number) => formatClock(at, preferences.language, preferences.hourCycle);
  const rules = countryRules(preferences.legalCountry);
  const ratio = breathRatio(rules);
  const limit = drivingLimit(rules, preferences.driverCategory);
  const value = (bac: number) => formatBacValue(bac, preferences.bacUnit, ratio, i18n.locale);

  // This evening's glasses alone, the same ones as on the Party screen; the morning after, those the level comes from.
  const evening = tonightOf({ drinks, water }, now, preferences.dayBoundaryHour, party?.startsAt ?? null);
  const tonight = party || evening.drinks.some((d) => d.abv > 0) ? evening : lastEveningOf({ drinks, water }, preferences.dayBoundaryHour);
  const alcohol = tonight.drinks.filter((d) => d.abv > 0 && d.consumedAt <= now);
  const waterN = tonight.water.filter((w) => w.at <= now).length;
  const intakes = drinks
    .filter((d) => d.abv > 0)
    .map((d) => ({ id: d.id, volumeMl: d.volumeMl, abv: d.abv, consumedAt: d.consumedAt, withFood: d.withFood, ...(d.food ? { food: d.food } : {}) }));
  const estimate = profile && intakes.length ? estimateBac(intakes, profile, now) : null;
  const driving = profile && intakes.length ? estimateDriving(intakes, profile, now, limit) : null;
  const drinking = !!estimate && estimate.bac > 0 && estimate.backToZeroAt !== null;
  if (!drinking && !party) return null;

  const show = lockScreenNumbers;
  const forecast = show ? showForecast(profile, intakes, now, estimate?.backToZeroAt ?? null, preferences.bacUnit, ratio, i18n.locale) : undefined;
  const zeroAt = drinking ? estimate!.backToZeroAt : null;
  const startAt = alcohol.length ? Math.min(...alcohol.map((d) => d.consumedAt)) : party ? party.startsAt : null;
  const under = driving && driving.underLimitAt !== null && driving.underLimitAt > now ? driving.underLimitAt : null;
  const span = zeroAt !== null && startAt !== null ? zeroAt - startAt : 0;
  const status = !estimate
    ? null
    : estimate.trend === "rising" && estimate.peak && estimate.peak.at > now
      ? i18n.t("liveActivity.rising", { time: clock(estimate.peak.at) })
      : estimate.trend === "falling"
        ? i18n.t("liveActivity.falling")
        : null;

  let partyPart: NightPayload["party"] = null;
  if (party) {
    const members = partyLive?.members ?? [];
    const here = members.filter((m) => m.response === "going" && m.homeSafeAt === null && (m.arrivedAt ?? m.lastActivityAt) != null);
    const homeN = members.filter((m) => m.response === "going" && m.homeSafeAt !== null).length;
    const hereN = here.length || members.filter((m) => m.response === "going").length;
    const venues = new Map<string, number>();
    for (const m of here) if (m.venue) venues.set(m.venue.name, (venues.get(m.venue.name) ?? 0) + 1);
    const venue = [...venues.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    const shown = here.slice(0, FACES);
    // QOL-27: in discreet mode no name leaves the app, not even unshown.
    partyPart = {
      name: show ? party.name || i18n.t(`newParty.moods.${party.mood}` as "newParty.moods.party") : "",
      venue: show ? venue : null,
      here: i18n.plural("liveActivity.here", hereN),
      hereN,
      home: homeN ? i18n.plural("liveActivity.home", homeN) : null,
      people: show ? shown.map((m) => ({ i: initials(m.displayName), c: avatarColor(m.userId) })) : [],
      more: Math.max(0, here.length - shown.length),
      alert: partyAlert(members, me, i18n, show, 2.0),
      endsAt: party.endsAt,
      ends: i18n.t("liveActivity.ends", { time: clock(party.endsAt) }),
      url: `live?id=${encodeURIComponent(party.id)}`,
    };
  }

  return {
    mode: party ? "party" : "solo",
    show,
    accent: party ? moodColour(party.mood) : themes.dark.amber,
    startAt,
    zeroAt,
    limitFrac: under !== null && span > 0 && startAt !== null ? (under - startAt) / span : null,
    bac: show && estimate ? value(estimate.bac) : null,
    bacForecast: show ? forecast : undefined,
    generatedAt: now,
    unit: show ? i18n.t(`units.${preferences.bacUnit}`) : null,
    bacColor: estimate ? bacColor(estimate.bac, limit) : null,
    stamp: i18n.t("liveActivity.stamp", { time: clock(now) }),
    status: show ? status : null,
    drinksN: alcohol.length,
    waterN,
    drinks: i18n.plural("party.drinks", alcohol.length),
    water: i18n.plural("party.waters", waterN),
    under: !show || !driving ? null : driving.rising ? i18n.t("party.drivingRising") : driving.tooCloseToCall ? i18n.t("liveActivity.driveClose") : under !== null ? i18n.t("liveActivity.under", { value: value(limit), time: clock(under) }) : null,
    // Driving gives no more away than back-to-zero, so it shows in discreet mode too.
    drive: drinking ? driveOf(driving, now, i18n, clock) : null,
    zeroLabel: zeroAt !== null ? i18n.t("liveActivity.title", { time: clock(zeroAt) }) : null,
    zeroClock: zeroAt !== null ? clock(zeroAt) : null,
    backToZero: i18n.t("party.backToZero"),
    lastAt: alcohol.length ? Math.max(...alcohol.map((d) => d.consumedAt)) : null,
    last: i18n.t("liveActivity.lastDrink"),
    lastClock: alcohol.length ? clock(Math.max(...alcohol.map((d) => d.consumedAt))) : null,
    zeroIn: zeroAt !== null ? i18n.t("liveActivity.zeroIn") : "",
    tonight: i18n.t("liveActivity.tonight"),
    estimate: i18n.t("liveActivity.estimate"),
    party: partyPart,
    actions: {
      again: i18n.t("liveActivity.again"),
      water: i18n.t("liveActivity.water"),
      sos: i18n.t("quick.sos"),
      home: party ? i18n.t("liveActivity.homeAction") : null,
    },
  };
}

let timer: ReturnType<typeof setTimeout> | undefined;
let ticker: ReturnType<typeof setInterval> | undefined;

function currentParty(now: number): { party: Party | null; live: LiveParty | null } {
  const { parties, live } = useCrewData.getState();
  const party = parties.find((p) => p.myResponse === "going" && p.closedAt === null && p.startsAt <= now && p.endsAt >= now) ?? null;
  return { party, live: party ? (live[party.id] ?? null) : null };
}

/** UTF-8 bytes, including multibyte translated strings. */
function utf8Size(value: string): number {
  return encodeURIComponent(value).replace(/%[0-9A-F]{2}/g, "x").length;
}

let startingPushActivity = false;
let knownStartAt = 0;
const RENEW_AFTER_MS = 7 * 3_600_000 + 45 * 60_000;
const attributesFor = (startedAt: number) => ({
  name: "Soirée Crew", startedAt, backgroundColor: themes.dark.bg,
  titleColor: themes.dark.text, subtitleColor: themes.dark.textMuted,
  progressViewTint: themes.dark.amber, progressViewLabelColor: themes.dark.text,
  deepLinkUrl: "/", timerType: "digital",
});
async function adoptLatestActivity(): Promise<void> {
  const activities = (await listPushActivities()).sort((a,b) => b.startedAt-a.startedAt);
  if (!activities.length) {
    knownStartAt=0;
    if (useAppStore.getState().liveActivityId) useAppStore.setState({liveActivityId:null});
    syncLiveActivity();
    return;
  }
  const latest=activities[0];
  if (!latest) return;
  const current=useAppStore.getState().liveActivityId;
  knownStartAt=latest.startedAt;
  if (current !== latest.activityId) {
    useAppStore.setState({liveActivityId:latest.activityId});
    syncLiveActivity();
  }
  for (const old of activities.slice(1)) void endPushActivity(old.activityId);
}


export function syncLiveActivity(): void {
  const mod = live();
  if (!mod) return;
  const { liveActivityId, preferences } = useAppStore.getState();
  const i18n = createTranslator(preferences.language);
  const now = Date.now();
  const { party, live: partyLive } = currentParty(now);
  // Only used to leave my own alerts out of the party's.
  const me = useSession.getState().session?.userId ?? null;
  try {
    const payload = buildNightPayload({ now, party, live: partyLive, me });
    if (!payload) {
      if (liveActivityId) {
        void endPushActivity(liveActivityId);
        if (useSession.getState().session) void api(`/v1/push/live-activities/${encodeURIComponent(liveActivityId)}`, { method: "DELETE" }).catch(() => undefined);
        useAppStore.setState({ liveActivityId: null });
      }
      return;
    }
    const end = payload.zeroAt ?? payload.party?.endsAt ?? null;
    const state = {
      // The plain line is what an older view, or a payload it cannot read, falls back to.
      title: payload.zeroLabel ?? payload.party?.ends ?? i18n.t("liveActivity.tonight"),
      subtitle: JSON.stringify(payload),
      ...(end !== null ? { progressBar: { date: end } } : {}),
    };
    // ActivityKit has a strict payload budget. Never send an oversized JSON snapshot.
    // A smaller snapshot retains the native countdown and all existing controls.
    if (utf8Size(state.subtitle) > 3500) {
      payload.bacForecast = undefined;
      state.subtitle = JSON.stringify(payload);
    }
    if (liveActivityId && knownStartAt > 0 && now - knownStartAt >= RENEW_AFTER_MS && !startingPushActivity) {
      // A new ActivityKit generation can survive another eight-hour window.
      startingPushActivity = true;
      const content = { title: state.title, subtitle: state.subtitle, ...(end !== null ? { timerEndDateInMilliseconds: end } : {}) };
      void startPushActivity(attributesFor(now), content).then((id) => {
        if (!id) return;
        const old = useAppStore.getState().liveActivityId;
        knownStartAt = now;
        useAppStore.setState({liveActivityId:id});
        syncLiveActivity();
        if (old && old !== id) {
          void endPushActivity(old);
          if (useSession.getState().session) void api(`/v1/push/live-activities/${encodeURIComponent(old)}`,{method:"DELETE"}).catch(() => undefined);
        }
      }).catch(() => undefined).finally(() => { startingPushActivity = false; });
    }
    if (liveActivityId) {
      void updatePushActivity(liveActivityId, {title:state.title,subtitle:state.subtitle,...(end !== null ? {timerEndDateInMilliseconds:end} : {})});
      // No secrets or credentials in the payload; API authenticates the current session.
      if (useSession.getState().session) void api("/v1/push/live-activities/state", {
        method: "PUT",
        body: { activityId: liveActivityId, attributes: attributesFor(knownStartAt || now), contentState: {
          title: state.title,
          subtitle: state.subtitle,
          ...(end !== null ? { timerEndDateInMilliseconds: end } : {}),
        } },
      }).catch(() => undefined);
    }
    else if (!startingPushActivity) {
      startingPushActivity = true;
      // Native Activity.request(pushType: .token) is mandatory for APNs updates.
      // Preserve the exact widget attributes and ContentState used by expo-live-activity.
      const attributes = attributesFor(now);
      const contentState = {
        title: state.title,
        subtitle: state.subtitle,
        ...(end !== null ? { timerEndDateInMilliseconds: end } : {}),
      };
      void startPushActivity(attributes, contentState)
        .then((id) => {
          if (!id) return;
          const current = useAppStore.getState().liveActivityId;
          const now = Date.now();
          const { party: activeParty, live: activePartyLive } = currentParty(now);
          const stillNeeded = buildNightPayload({ now, party: activeParty, live: activePartyLive, me: useSession.getState().session?.userId ?? null });
          if (!stillNeeded || (current && current !== id)) {
            void endPushActivity(id);
            return;
          }
          knownStartAt=now;
          useAppStore.setState({ liveActivityId: id });
          syncLiveActivity();
        })
        .catch(() => undefined)
        .finally(() => { startingPushActivity = false; });
    }
  } catch {
    // Live Activities turned off for the app, or an iOS older than 16.2: the app works without.
    useAppStore.setState({ liveActivityId: null });
  }
}

/** Follows what is logged and the party, and refreshes the figure each minute while the app is open. */
export function watchLiveActivity(): void {
  if (Platform.OS !== "ios") return;
  // Registration is session-scoped: a new login must always re-register its own tokens.
  const seen = new Map<string, string>();
  const pending = new Set<string>();
  const register = ({ activityId, token, startedAt }: {activityId:string;token:string;startedAt:number}) => {
    const old=useAppStore.getState().liveActivityId;
    if (startedAt > knownStartAt) {
      if (old && old !== activityId && useSession.getState().session) void api(`/v1/push/live-activities/${encodeURIComponent(old)}`,{method:"DELETE"}).catch(() => undefined);
      knownStartAt=startedAt;
      useAppStore.setState({liveActivityId:activityId});
      syncLiveActivity();
      if (old && old!==activityId) void endPushActivity(old);
    }
    const session = useSession.getState().session;
    if (!session) return;
    const key = `${session.url}:${session.userId}:${activityId}:${token}`;
    if (seen.get(activityId) === key || pending.has(key)) return;
    pending.add(key);
    void api("/v1/push/live-activities", { method: "POST", body: { activityId, token, startedAt } })
      .then(() => {
        syncLiveActivity(); // Send the encrypted server snapshot once token registration succeeds.
        const current = useSession.getState().session;
        if (current?.url === session.url && current.userId === session.userId && current.token === session.token) seen.set(activityId, key);
      })
      .catch(() => undefined)
      .finally(() => pending.delete(key));
  };
  const observe = () => observeActivityTokens(register);
  let stopObserving = observe();
  const startTokens = new Map<string,string>();
  const registerStart = (token:string) => {
    const session=useSession.getState().session;
    if (!session || startTokens.get(session.token)===token) return;
    void api("/v1/push/live-activities/start-token",{method:"POST",body:{token}})
      .then(() => { if (useSession.getState().session?.token===session.token) startTokens.set(session.token,token); })
      .catch(() => undefined);
  };
  let stopStartObserving=observeStartTokens(registerStart);
  void adoptLatestActivity();
  useSession.subscribe((state, previous) => {
    if (state.session?.token === previous.session?.token && state.session?.url === previous.session?.url) return;
    seen.clear();
    startTokens.clear();
    stopStartObserving();
    stopStartObserving=observeStartTokens(registerStart);
    stopObserving();
    stopObserving = observe();
  });
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(syncLiveActivity, 800);
  };
  const tick = (on: boolean) => {
    clearInterval(ticker);
    if (on) ticker = setInterval(syncLiveActivity, 60_000);
  };
  schedule();
  tick(true);
  AppState.addEventListener("change", (status) => {
    const active = status === "active";
    tick(active);
    // A delayed JS timer is not reliable once iOS suspends the app.
    // Publish the latest snapshot synchronously before suspension; refresh on resume.
    if (active) {
      stopObserving();
      stopObserving = observe();
      stopStartObserving();
      stopStartObserving=observeStartTokens(registerStart);
      void adoptLatestActivity();
      schedule();
    }
    else {
      clearTimeout(timer);
      syncLiveActivity();
    }
  });
  useAppStore.subscribe((state, previous) => {
    if (
      state.drinks === previous.drinks &&
      state.water === previous.water &&
      state.profile === previous.profile &&
      state.lockScreenNumbers === previous.lockScreenNumbers &&
      state.preferences === previous.preferences
    )
      return;
    schedule();
  });
  useCrewData.subscribe((state, previous) => {
    if (state.parties !== previous.parties || state.live !== previous.live) schedule();
  });
}
