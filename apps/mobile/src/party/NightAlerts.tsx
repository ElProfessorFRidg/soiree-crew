import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { POISONING_CARD_THRESHOLD } from "@crew/bac";
import { size } from "@crew/design-tokens";
import { breathRatio, countryRules, formatBacValue } from "@crew/units";
import { useChat } from "@/chat/store";
import { useCrewNames } from "@/crew/names";
import { useT, type Translator } from "@/i18n";
import { formatClock, formatDuration } from "@/i18n/format";
import { haptic } from "@/motion/haptics";
import { refreshLiveParty, sayStillOut, sayWithMe, setPartyStatus, useCrewData, useEndedParty, useLiveParty, useStillOut, type LiveMember } from "@/server/crewData";
import { showFailure } from "@/server/errors";
import { useSession } from "@/server/session";
import { useNow } from "@/state/hooks";
import { useLevelNow } from "@/state/levelNow";
import { useAppStore } from "@/state/store";
import { openDirections } from "@/venues/directions";
import { useTheme } from "@/theme";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/controls";
import { Text } from "@/ui/Text";
import { showToast } from "@/ui/Toast";
import { homeCheckView, liveRoute, silenceMs } from "./rules";

export const mapUrl = (p: { lat: number; lng: number }) => `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=18/${p.lat}/${p.lng}`;

/** O-88: a crew member's estimate is past 2.0 g/L. The signs, the number to call, the SOS. */
function DangerCard({ name, partyId, i18n }: { name: string; partyId: string; i18n: Translator }) {
  const theme = useTheme();
  const preferences = useAppStore((state) => state.preferences);
  const rules = countryRules(preferences.legalCountry);
  const number = rules.emergency.ambulance ?? rules.emergency.primary;
  const threshold = `${formatBacValue(POISONING_CARD_THRESHOLD, preferences.bacUnit, breathRatio(rules), i18n.locale)} ${i18n.t(`units.${preferences.bacUnit}`)}`;
  return (
    <Panel tint="danger" style={styles.panel}>
      <Text variant="h3" color={theme.tint.dangerTextStrong} accessibilityLiveRegion="assertive">
        {i18n.t("nightAlerts.dangerTitle", { name, value: threshold })}
      </Text>
      <Text color={theme.tint.dangerText}>{i18n.t("party.poisoningBody", { number })}</Text>
      <Button label={i18n.t("party.callEmergency", { number })} icon="phone" variant="danger" height={52} onPress={() => void Linking.openURL(`tel:${number}`)} />
      <View style={styles.row}>
        <Button label={i18n.t("party.sos")} icon="alert" variant="secondary" height={48} style={styles.flex} onPress={() => router.push("/sos")} />
        <Button label={i18n.t("unwell.see")} icon="pin" variant="outline" height={48} style={styles.flex} onPress={() => router.push(liveRoute(partyId))} />
      </View>
    </Panel>
  );
}

/** One silent person: since when, their battery, and "with me" for whoever is standing next to them. */
function QuietPerson({ member, name, partyId, now, i18n }: { member: LiveMember; name: string; partyId: string; now: number; i18n: Translator }) {
  const hourCycle = useAppStore((state) => state.preferences.hourCycle);
  const [sending, setSending] = useState(false);
  const withMe = () => {
    haptic.select();
    setSending(true);
    void sayWithMe(partyId, member.userId)
      .catch(showFailure(i18n))
      .finally(() => setSending(false));
  };
  return (
    <View style={styles.person}>
      <View style={styles.fill}>
        <Text variant="h3" accessibilityLiveRegion="polite">
          {i18n.t("nightAlerts.quietTitle", { name, duration: formatDuration(silenceMs(member, now), i18n.language) })}
        </Text>
        {member.batteryLow ? (
          <Text variant="small">
            {member.batteryLowAt ? i18n.t("nightAlerts.batterySince", { time: formatClock(member.batteryLowAt, i18n.language, hourCycle) }) : i18n.t("live.battery")}
          </Text>
        ) : null}
      </View>
      <Button label={i18n.t("nightAlerts.withMe")} accessibilityLabel={`${i18n.t("nightAlerts.withMe")}, ${name}`} icon="check" variant="secondary" height={48} loading={sending} onPress={withMe} />
    </View>
  );
}

/** N-29 and QOL-10: no sign of life for longer than the party allows. One card, however many they are. */
function QuietCard({ members, nameOf, partyId, now, i18n }: { members: LiveMember[]; nameOf: (id: string, fallback: string) => string; partyId: string; now: number; i18n: Translator }) {
  const lastKnown = members.length === 1 ? members[0]!.lastKnown : null;
  const mapsApp = useAppStore((state) => state.preferences.mapsApp);
  return (
    <Panel tint="amber" style={styles.panel}>
      {members.map((m) => (
        <QuietPerson key={m.userId} member={m} name={nameOf(m.userId, m.displayName)} partyId={partyId} now={now} i18n={i18n} />
      ))}
      <View style={styles.row}>
        {lastKnown ? (
          <Button label={i18n.t("nightAlerts.lastKnown")} icon="pin" variant="secondary" height={48} style={styles.flex} onPress={() => void openDirections(mapsApp, { ...lastKnown, label: nameOf(members[0]!.userId, members[0]!.displayName) })} />
        ) : null}
        <Button label={i18n.t("unwell.see")} variant="outline" height={48} style={styles.flex} onPress={() => router.push(liveRoute(partyId))} />
      </View>
    </Panel>
  );
}

/** N-25: the night is over. Am I home, and who is not yet? */
function HomeCheck({ i18n, now }: { i18n: Translator; now: number }) {
  const ended = useEndedParty(now);
  const live = useCrewData((state) => (ended ? state.live[ended.id] : undefined));
  const me = useSession((state) => state.session?.userId);
  const nameOf = useCrewNames(ended?.crewId);
  const conversations = useChat((state) => state.conversations);
  const stillOutUntil = useStillOut((state) => (ended ? (state[ended.id] ?? 0) : 0));
  const big = useLevelNow((state) => state.level === 3);
  useEffect(() => {
    if (ended) void refreshLiveParty(ended.id).catch(() => undefined);
  }, [ended?.id]);
  if (!ended || !live) return null;
  const { missing, ...view } = homeCheckView(live.members, me);
  const asked = view.asked && stillOutUntil <= now;
  if (!asked && missing.length === 0) return null;
  // The shortest way to ask: the person when only one is missing and we already talk, else the night's chat, else the crew's.
  const open = conversations.filter((c) => c.inGroup && !c.readOnly);
  const talk =
    (missing.length === 1 ? open.find((c) => c.kind === "direct" && c.otherUserId === missing[0]!.userId) : undefined) ??
    open.find((c) => c.partyId === ended.id) ??
    open.find((c) => c.kind === "crew" && c.crewId === ended.crewId);
  return (
    <Panel {...(asked ? { tint: "amber" as const } : {})} style={styles.panel}>
      {asked ? (
        <>
          <Text variant="h3">{i18n.t("homeCheck.title", { party: ended.name || i18n.t(`newParty.moods.${ended.mood}`) })}</Text>
          <Button
            label={i18n.t("live.imHome")}
            icon="home"
            height={big ? size.levelThreeTarget : 56}
            onPress={() => {
              haptic.confirmed();
              void setPartyStatus(ended.id, { homeSafe: true })
                .then(() => showToast({ message: i18n.t("party.homeMarked") }))
                .catch(showFailure(i18n));
            }}
          />
          <Button
            label={i18n.t("homeCheck.stillOut")}
            variant="secondary"
            height={big ? size.levelThreeTarget : 48}
            onPress={() => {
              haptic.select();
              void sayStillOut(ended.id).catch(showFailure(i18n));
            }}
          />
        </>
      ) : null}
      {missing.length ? (
        <View style={styles.person}>
          <Text style={styles.fill} accessibilityLiveRegion="polite">
            {i18n.t("homeCheck.notYet", { names: missing.map((m) => nameOf(m.userId, m.displayName)).join(", ") })}
          </Text>
          {talk ? (
            <Button
              label={talk.kind === "direct" ? i18n.t("homeCheck.askOne", { name: nameOf(missing[0]!.userId, missing[0]!.displayName) }) : i18n.t("homeCheck.askCrew")}
              variant="secondary"
              height={48}
              onPress={() => router.push({ pathname: "/chat/[id]", params: { id: talk.id } })}
            />
          ) : null}
        </View>
      ) : null}
    </Panel>
  );
}

/** The night's alerts at the top of the Party and Crew screens: danger first, then silences, then the way home. */
export function NightAlerts() {
  const i18n = useT();
  const now = useNow(30_000);
  const current = useLiveParty();
  const me = useSession((state) => state.session?.userId);
  const nameOf = useCrewNames(current?.party.crewId);
  const members = (current?.live?.members ?? []).filter((m) => m.userId !== me && m.response === "going" && m.homeSafeAt === null);
  const danger = members.filter((m) => m.bac !== null && m.bac >= POISONING_CARD_THRESHOLD);
  const quiet = members.filter((m) => m.quiet && !danger.includes(m));
  return (
    <>
      {current
        ? danger.map((m) => <DangerCard key={`d-${m.userId}`} name={nameOf(m.userId, m.displayName)} partyId={current.party.id} i18n={i18n} />)
        : null}
      {current && quiet.length ? <QuietCard members={quiet} nameOf={nameOf} partyId={current.party.id} now={now} i18n={i18n} /> : null}
      {current ? null : <HomeCheck i18n={i18n} now={now} />}
    </>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 10 },
  row: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
  person: { flexDirection: "row", alignItems: "center", gap: 12 },
  fill: { flex: 1, gap: 2 },
  flex: { flexGrow: 1, flexBasis: 140 },
});
