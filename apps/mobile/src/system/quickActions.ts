import { useEffect } from "react";
import { Platform } from "react-native";
import { router } from "expo-router";
import * as QuickActions from "expo-quick-actions";
import { useQuickActionRouting } from "expo-quick-actions/router";
import { logDrink, logWater } from "@/drinks/actions";
import { pourNow } from "@/drinks/pourNow";
import { offerUndo, offerWaterUndo } from "@/drinks/undoToast";
import type { Translator } from "@/i18n";
import { haptic } from "@/motion/haptics";
import { refreshParties, setPartyStatus, useCrewData, type Party } from "@/server/crewData";
import { showFailure } from "@/server/errors";
import { useAppStore } from "@/state/store";
import { showToast } from "@/ui/Toast";

export type QuickAction = "again" | "water" | "home";

/** N-25: how long after a night the server still asks who is home. */
const HOME_WINDOW_MS = 6 * 3_600_000;

/** The party someone gets home from: the one going on, else the latest that ended in the hours before. */
function partyToLeave(parties: Party[], now: number): Party | undefined {
  const endOf = (p: Party) => p.closedAt ?? p.endsAt;
  const on = (p: Party) => (endOf(p) >= now && p.closedAt === null ? 1 : 0);
  return parties
    .filter((p) => p.myResponse === "going" && p.startsAt <= now && endOf(p) >= now - HOME_WINDOW_MS)
    .sort((a, b) => on(b) - on(a) || b.startsAt - a.startsAt)[0];
}

/** Opened from the lock screen the app may know no party yet: the server says, and the person always gets an answer. */
async function tellHome(i18n: Translator): Promise<void> {
  const known = () => partyToLeave(useCrewData.getState().parties, Date.now());
  let party = known();
  if (!party) {
    await refreshParties();
    party = known();
  }
  if (!party) {
    router.push("/home");
    return;
  }
  await setPartyStatus(party.id, { homeSafe: true });
  haptic.confirmed();
  showToast({ message: i18n.t("party.homeMarked") });
}

/**
 * QOL-04: the same thing as the big buttons on the party screen, from outside the app. A long
 * press on the icon, a deep link (soireecrew://quick/again) for the Action Button or a Shortcut.
 */
export function runQuickAction(action: QuickAction, i18n: Translator): void {
  if (action === "home") {
    // HUB-02: "I'm home" from the Live Activity. People get home once the party is over too.
    void tellHome(i18n).catch(showFailure(i18n));
    return;
  }
  if (action === "water") {
    const water = logWater();
    if (water) offerWaterUndo(water, i18n);
    return;
  }
  const { preferences } = useAppStore.getState();
  const drink = logDrink(pourNow(), Date.now());
  if (drink) offerUndo(drink, i18n, preferences.hourCycle);
}

/** Sets the icon's long-press menu in the app language and answers it. Mounted in the tabs layout. */
export function useHomeScreenActions(i18n: Translator): void {
  useEffect(() => {
    if (Platform.OS === "web") return;
    void QuickActions.setItems([
      { id: "again", title: i18n.t("quick.again"), icon: Platform.OS === "ios" ? "symbol:plus.circle.fill" : undefined, params: { href: "/quick/again" } },
      { id: "water", title: i18n.t("quick.water"), icon: Platform.OS === "ios" ? "symbol:drop.fill" : undefined, params: { href: "/quick/water" } },
      { id: "add", title: i18n.t("quick.add"), icon: Platform.OS === "ios" ? "symbol:list.bullet" : undefined, params: { href: "/add-drink" } },
      { id: "sos", title: i18n.t("quick.sos"), icon: Platform.OS === "ios" ? "symbol:sos" : undefined, params: { href: "/sos" } },
    ]).catch(() => undefined);
  }, [i18n]);
  useQuickActionRouting();
}
