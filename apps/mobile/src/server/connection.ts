import { haptic } from "@/motion/haptics";
import { AppState as RNAppState } from "react-native";
import type { UserPreferences } from "@crew/units";
import type { CustomDrink } from "@/drinks/presets";
import { createTranslator } from "@/i18n";
import { clearAccountHistory, followPhoneHourCycle, useAppStore } from "@/state/store";
import { endPushActivity } from "../../modules/crew-activity-tokens";
import { useCrewCards } from "@/games/crewCards";
import { useSeenCards } from "@/games/seenCards";
import { useGamesStore } from "@/games/store";
import { stopOuting } from "@/location/outing";
import { sendPendingAudiences } from "@/onboarding/pendingAudiences";
import { linkProfilePhoto } from "@/onboarding/profilePhoto";
import { forgetFaces } from "./faces";
import { cancelEveryNotification, refreshReminders } from "@/reminders/reminders";
import { dropForeignUploads } from "@/photos/uploads";
import { useLastAccount } from "./lastAccount";
import { usePendingInvite } from "./pendingInvite";
import { usePendingReferral } from "./pendingReferral";
import { usePendingGames } from "./gameData";
import { useRestore } from "./restore";
import { onPartyAlert } from "@/party/alerts";
import { flush, onSyncEvent, setTransport, submit } from "@/sync/engine";
import { HttpTransport } from "@/sync/httpTransport";
import { LocalTransport } from "@/sync/localTransport";
import { writeRoute } from "@/sync/route";
import { pulledSettings, settingsToSend } from "@/sync/settings";
import type { DrinkEntry, StoredProfile } from "@/sync/types";
import { api } from "./api";
import { refreshCrews, refreshLiveParty, refreshParties, sayAwake, useCrewData } from "./crewData";
import { refreshRadar, refreshSos, useRadar } from "./radarData";
import { closeSosAlert } from "./sosAlert";
import { emitLiveHint } from "./liveHints";
import { clearInvitations, pulseFeed, refreshInvitations } from "./socialData";
import { endSession, sessionStillCurrent, useSession, type ServerSession } from "./session";
import { showToast } from "@/ui/Toast";
import { backupIfDue } from "@/chat/backup";
import { forgetChat, onChatHint, onTyping, startChat } from "@/chat/engine";
import { onCheers } from "@/party/cheers";
import { checkBudget } from "@/money/budgetAlert";
import { clearInbox, refreshInbox } from "@/notify/inbox";
import { forgetPush, onNotificationHint, registerForPush } from "@/notify/push";

type Deleted = { id: string; deleted: true };
interface SyncResponse {
  serverTime: number;
  drinks: (Deleted | (Omit<DrinkEntry, "sync"> & { verified: boolean }))[];
  water: (Deleted | { id: string; at: number })[];
  customDrinks: (Deleted | CustomDrink)[];
  preferences: Partial<UserPreferences> | null;
  profile: StoredProfile | null;
  /** Missing on older servers. */
  healthWithdrawnAt?: number | null;
}

const isDeleted = (item: object): item is Deleted => "deleted" in item;

/** Ids with a write still in the queue: the server copy must not overwrite them (SYNC-03). */
function pendingIds(): Set<string> {
  const ids = new Set<string>();
  for (const { mutation } of useAppStore.getState().outbox) {
    if ("drink" in mutation) ids.add(mutation.drink.id);
    if ("water" in mutation) ids.add(mutation.water.id);
  }
  return ids;
}

/** Delta sync (SYNC-05): the server copy wins for everything not waiting in the queue. */
export async function pull(): Promise<void> {
  const requestSession = useSession.getState().session;
  if (!requestSession) return;
  const state = useAppStore.getState();
  const since = state.syncCursor ?? 0;
  const data = await api<SyncResponse>(`/v1/sync?since=${since}`);
  // Authentication may have changed while fetch was pending: do not resurrect old account data.
  if (!sessionStillCurrent(requestSession)) return;
  const pending = pendingIds();
  const first = useAppStore.getState().syncCursor === null;

  useAppStore.setState((current) => {
    const drinks = new Map(current.drinks.map((d) => [d.id, d]));
    for (const item of data.drinks) {
      if (pending.has(item.id)) continue;
      if (isDeleted(item)) drinks.delete(item.id);
      else {
        const { verified: _verified, ...drink } = item;
        drinks.set(item.id, { ...drink, sync: "saved" });
      }
    }
    const water = new Map(current.water.map((w) => [w.id, w]));
    for (const item of data.water) {
      if (pending.has(item.id)) continue;
      if (isDeleted(item)) water.delete(item.id);
      else water.set(item.id, { id: item.id, at: item.at, sync: "saved" });
    }
    const customDrinks = new Map(current.customDrinks.map((d) => [d.id, d]));
    for (const item of data.customDrinks) {
      if (isDeleted(item)) customDrinks.delete(item.id);
      else customDrinks.set(item.id, item);
    }
    return {
      drinks: [...drinks.values()],
      water: [...water.values()],
      customDrinks: [...customDrinks.values()],
      ...pulledSettings(current, data, current.outbox),
      syncCursor: data.serverTime,
      healthWithdrawnAt: data.healthWithdrawnAt ?? current.healthWithdrawnAt,
    };
  });
  followPhoneHourCycle();
  uploadLocalHistory(new Set([...data.drinks, ...data.water, ...data.customDrinks].map((item) => item.id)));
  if (!first) return;
  const { preferences, profile, outbox } = useAppStore.getState();
  for (const mutation of settingsToSend({ preferences, profile }, data, outbox)) submit(mutation);
}

/** Whether signing out leaves a way back in: a password or an Apple identity. Kept, so it is known offline too. */
export async function readCanReturn(): Promise<boolean> {
  const credentials = await api<{ hasPassword: boolean; apple?: boolean }>("/v1/me/credentials");
  const canReturn = credentials.hasPassword || credentials.apple === true;
  useLastAccount.setState({ canReturn });
  return canReturn;
}

/**
 * First link with a server: what was logged before the account existed goes up once. After the first
 * pull, never before: what the account has or deleted elsewhere (`known`) must not go up again.
 */
function uploadLocalHistory(known: ReadonlySet<string>): void {
  const state = useAppStore.getState();
  if (state.uploadedToServerAt) return;
  const queued = pendingIds();
  const only = <T extends { id: string }>(list: readonly T[]) => list.filter(({ id }) => !known.has(id) && !queued.has(id));
  for (const drink of only(state.drinks)) submit({ kind: "drink.add", drink: { ...drink, sync: "pending" } });
  for (const water of only(state.water)) submit({ kind: "water.add", water: { ...water, sync: "pending" } });
  for (const custom of only(state.customDrinks)) submit({ kind: "customDrink.set", drink: custom, previous: custom });
  useAppStore.setState({ uploadedToServerAt: Date.now() });
}

function routeWrites(session: ServerSession | null): void {
  const route = writeRoute(session !== null, useAppStore.getState());
  setTransport(route === "server" ? new HttpTransport() : route === "phone" ? new LocalTransport() : null);
}

/**
 * O-13: another account signs in on this phone, or this one signs out (`userId` null). Everything the previous one
 * left goes: history, body profile, vault, level, crews and their cards, alerts, reminders already scheduled, the
 * background position, an invite it had opened, the players of its games, and any photo or result it queued.
 */
export function wipePreviousAccount(userId: string | null): void {
  // Clearing account-bound stores must also remove the old account's lock
  // screen activity; resetting its JS id alone would leave it visible on iOS.
  const activityId = useAppStore.getState().liveActivityId;
  if (activityId) void endPushActivity(activityId);
  clearAccountHistory(userId === null);
  void stopOuting().catch(() => undefined);
  void cancelEveryNotification().then(refreshReminders).catch(() => undefined);
  useCrewData.setState({ crews: [], parties: [], live: {}, checkIn: { open: null, askedAt: Date.now() } });
  forgetFaces();
  useCrewCards.setState({ byCrew: {} });
  useRadar.setState({ byCrew: {}, sos: [], mine: [] });
  closeSosAlert();
  usePendingInvite.setState({ invite: null });
  usePendingReferral.setState({ referral: null });
  usePendingGames.setState({ queue: [], wins: [] });
  useGamesStore.setState(useGamesStore.getInitialState());
  useSeenCards.setState(useSeenCards.getInitialState());
  dropForeignUploads(userId ?? "");
  // Signed out: what is logged from here on belongs to no account and stays on the phone.
  routeWrites(useSession.getState().session);
}

let socket: WebSocket | null = null;
let retry = 0;
/** The socket was lost, or never opened, since the last full refresh. */
let dropped = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let stopped = true;
const FOREGROUND_REFRESH_MS = 15_000;
/** Close codes of the live socket: a token out of date, a phone signed out from another one. */
const REFUSED = 4401;
const REVOKED = 4403;

function openSocket(session: ServerSession): void {
  if (stopped || socket) return;
  const url = `${session.url.replace(/^http/, "ws")}/v1/live?token=${encodeURIComponent(session.token)}`;
  const ws = new WebSocket(url);
  socket = ws;
  ws.onopen = () => {
    if (socket !== ws || stopped || !sessionStillCurrent(session)) return;
    retry = 0;
    // Anything that arrived while the socket was down is picked up now: hints are never sent twice,
    // and one of them may be an SOS.
    if (dropped) {
      dropped = false;
      void refreshAll();
    }
    void startChat()
      .then(() => backupIfDue())
      .catch(() => undefined);
    // O-43: open lists (friends, notices) refetch after a reconnect.
    emitLiveHint("open");
  };
  ws.onmessage = (event) => {
    if (socket !== ws || stopped || !sessionStillCurrent(session)) return;
    try {
      const message = JSON.parse(String(event.data)) as {
        type: string;
        partyId?: string;
        crewId?: string;
        conversationId?: string;
        userId?: string;
        withName?: string;
        proof?: boolean;
        mention?: boolean;
        id?: string;
        kind?: string;
        alert?: boolean;
      };
      emitLiveHint(message.type);
      // O-38: a new inbox item; the inbox decides how it shows.
      if (message.type === "notification" && message.id && message.kind) {
        void onNotificationHint({ id: message.id, kind: message.kind, alert: Boolean(message.alert) }).catch(() => undefined);
      }
      if (message.type === "cheers") onCheers(message.withName ?? "", Boolean(message.proof));
      if (message.type === "chat.typing" && message.conversationId && message.userId) onTyping(message.conversationId, message.userId);
      else if (message.type.startsWith("chat.")) onChatHint(message.type, message.conversationId);
      if (message.type === "party.changed" && message.partyId) void refreshLiveParty(message.partyId).catch(() => undefined);
      if (message.type === "party.changed" || message.type === "crew.changed") void refreshParties().catch(() => undefined);
      // N-20: an expense or a round may have pushed tonight past the budget.
      if (message.type === "party.changed" || message.type === "crew.changed") void checkBudget();
      if (message.type === "crew.changed") {
        void refreshCrews().catch(() => undefined);
        void refreshSos().catch(() => undefined);
        if (message.crewId) void refreshRadar(message.crewId).catch(() => undefined);
      }
      if (message.type === "sync") void pull().catch(() => undefined);
      // O-36: the Crew tab badge follows anything that adds or answers an invitation; N-31 mentions too.
      if (["invites.changed", "friends.changed", "party.changed", "crew.changed"].includes(message.type) || (message.type === "feed.changed" && message.mention)) {
        void refreshInvitations().catch(() => undefined);
      }
      if (message.type === "feed.changed" && message.crewId) pulseFeed(message.crewId);
      if ((message.type === "party.unwell" || message.type === "party.quiet" || message.type === "party.danger" || message.type === "party.homeCheck") && message.partyId) {
        // N-36, N-29, O-88, N-25: a heads-up; the banners on the party screen say who and what to do.
        onPartyAlert(message.type, message.partyId, message.userId);
        void refreshLiveParty(message.partyId).catch(() => undefined);
      }
      // With the inbox (O-38) the new-device notice arrives as a notification; older servers send only this hint.
      if (message.type === "security.newDevice" && !hasInbox) showToast({ message: createTranslator(useAppStore.getState().preferences.language).t("account.newDevice") });
    } catch {
      // A malformed hint is ignored: the next foreground sync catches up anyway.
    }
  };
  ws.onclose = (event) => {
    // A late close from the previous account must not clear a newer socket.
    if (socket !== ws) return;
    socket = null;
    if (stopped) return;
    if (event?.code === REFUSED || event?.code === REVOKED) {
      void endSession(session.token, event.code === REVOKED);
      return;
    }
    dropped = true;
    // Backoff with jitter, capped at 30 s.
    const delay = Math.min(30_000, 1_000 * 2 ** retry) * (0.5 + Math.random() / 2);
    retry += 1;
    retryTimer = setTimeout(() => {
      const current = useSession.getState().session;
      if (current) openSocket(current);
    }, delay);
  };
}

/** Servers without the notification inbox answer 404: the app then keeps the older hints. */
let hasInbox = false;

async function refreshAll(): Promise<void> {
  const requestSession = useSession.getState().session;
  if (!requestSession) return;
  await flush();
  if (!sessionStillCurrent(requestSession)) return;
  // N-35: the inbox is fetched on every return to the foreground, which also covers builds without push.
  const inbox = refreshInbox().then(
    () => {
      if (sessionStillCurrent(requestSession)) hasInbox = true;
    },
    () => undefined,
  );
  const [mine, crews] = await Promise.allSettled([pull(), refreshCrews(), refreshParties(), refreshSos(), refreshInvitations(), inbox, sendPendingAudiences()]);
  if (!sessionStillCurrent(requestSession)) return;
  useRestore.setState({ state: mine.status === "fulfilled" && crews.status === "fulfilled" ? "done" : "failed" });
  await Promise.allSettled(useCrewData.getState().crews.map((crew) => refreshRadar(crew.id)));
}

let unsubscribeAppState: (() => void) | null = null;
let unsubscribeSync: (() => void) | null = null;

/** Called whenever the session changes: picks the transport and keeps the socket alive. */
export function connect(session: ServerSession | null): void {
  stopped = true;
  dropped = false;
  socket?.close();
  socket = null;
  if (retryTimer) clearTimeout(retryTimer);
  unsubscribeAppState?.();
  unsubscribeSync?.();

  routeWrites(session);
  if (!session) {
    if (useSession.getState().revoked) {
      const owner = useAppStore.getState().accountUserId;
      useSession.setState({ revoked: false });
      wipePreviousAccount(null);
      showToast({ message: createTranslator(useAppStore.getState().preferences.language).t("account.revoked"), durationMs: 8_000 });
      if (owner) void forgetChat(owner).catch(() => undefined);
    }
    clearInvitations();
    clearInbox();
    forgetPush();
    hasInbox = false;
    void flush();
    return;
  }
  stopped = false;
  const owner = useAppStore.getState().accountUserId;
  if (owner && owner !== session.userId) wipePreviousAccount(session.userId);
  // History that belonged to no account yet goes up to this one, once.
  else if (!owner) useAppStore.setState({ uploadedToServerAt: null, syncCursor: null, healthWithdrawnAt: null });
  useAppStore.setState({ accountUserId: session.userId });
  if (owner !== session.userId) useRestore.setState({ state: "running" });
  void refreshAll();
  void linkProfilePhoto(owner === null).catch(() => undefined);
  void readCanReturn().catch(() => undefined);
  void registerForPush().catch(() => undefined);
  openSocket(session);

  let lastForeground = 0;
  const subscription = RNAppState.addEventListener("change", (status) => {
    if (status !== "active") return;
    // Flicking between apps fires "active" again and again: one catch-up per 15 s is plenty,
    // the live socket carries anything in between.
    if (Date.now() - lastForeground < FOREGROUND_REFRESH_MS) return;
    lastForeground = Date.now();
    sayAwake();
    void refreshAll();
    const current = useSession.getState().session;
    if (current && !socket) openSocket(current);
  });
  unsubscribeAppState = () => subscription.remove();
  // A drink confirmed by the server may change the live party: refetch it.
  unsubscribeSync = onSyncEvent((event) => {
    if (event.type === "accepted" && (event.mutation.kind === "drink.add" || event.mutation.kind === "water.add")) {
      void refreshParties().catch(() => undefined);
    }
  });
}
