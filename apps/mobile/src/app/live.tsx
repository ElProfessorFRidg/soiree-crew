import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Linking, StyleSheet, View } from "react-native";
import Animated, { FadeIn, LinearTransition } from "react-native-reanimated";
import { duration, space } from "@crew/design-tokens";
import { breathRatio, countryRules, formatBacValue } from "@crew/units";
import { bacTextColor } from "@/drinks/display";
import { useT, type Translator } from "@/i18n";
import { useCrewNames } from "@/crew/names";
import { formatClock, formatDayTime, formatDuration } from "@/i18n/format";
import { easings } from "@/motion/easing";
import { haptic } from "@/motion/haptics";
import { PartyAnswer } from "@/party/PartyAnswer";
import { ApiError } from "@/server/api";
import { cancelParty, closeParty, hostsAtHome, refreshLiveParty, reopenParty, setPartyStatus, setQuietAfter, useCrewData, type LiveMember } from "@/server/crewData";
import { mapUrl } from "@/party/NightAlerts";
import { KeepGroup, useCanKeep } from "@/party/KeepGroup";
import { PartyCode } from "@/party/PartyCode";
import { PartyPlaceRow } from "@/party/PartyPlace";
import { paceTrend, planActions, silenceMs } from "@/party/rules";
import { Stepper } from "@/ui/Stepper";
import { useSession } from "@/server/session";
import { useNow } from "@/state/hooks";
import { useAppStore } from "@/state/store";
import { markPartyLaunched } from "@/reminders/reminders";
import { useTheme } from "@/theme";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { Panel, Switch, Tag } from "@/ui/controls";
import { Screen } from "@/ui/Screen";
import { Numeral, Text } from "@/ui/Text";
import { showToast } from "@/ui/Toast";
import { useEcoInterval } from "@/power/eco";
import { ScalePressable } from "@/ui/Pressable";
import { startSharing, stopSharing, useLiveShare } from "@/location/liveShare";
import { showFailure } from "@/server/errors";
import { confirmAction } from "@/ui/confirm";
import { OpenPartyPanel } from "@/crew/OpenParty";
import { ReportPanel } from "@/moderation/ReportPanel";
import { OpenSettingsButton } from "@/system/OpenSettingsButton";

/** Live dashboard refresh while the screen is open, on top of socket hints (O-37). */
const REFRESH_MS = 20_000;

/** What was logged, and nothing for someone who logged nothing: that is not "0 drinks". */
function loggedText(member: LiveMember, i18n: Translator): string | null {
  const parts: string[] = [];
  if (member.drinks > 0) parts.push(i18n.plural("party.drinks", member.drinks));
  if (member.drinks > 0 && member.pace?.lastHour) parts.push(i18n.plural("live.lastHour", member.pace.lastHour));
  if (member.water > 0) parts.push(i18n.plural("party.waters", member.water));
  return parts.length ? parts.join(", ") : null;
}

type NightStage = "before" | "on" | "closed";

function MemberRow({ member, me, crewId, stage, seesLevels }: { member: LiveMember; me: boolean; crewId?: string; stage: NightStage; seesLevels: boolean }) {
  const i18n = useT();
  // QOL-11: the crew's name for this person, told apart from a namesake.
  const name = useCrewNames(crewId)(member.userId, member.displayName);
  const theme = useTheme();
  const preferences = useAppStore((state) => state.preferences);
  const rules = countryRules(preferences.legalCountry);
  const now = useNow(30_000);
  const home = member.homeSafeAt !== null;
  const absent = member.response !== "going";
  const on = stage === "on";
  // Someone at home has no pace any more, and a night that is over has none either.
  const trend = on && !home ? paceTrend(member.pace) : null;
  const logged = absent || stage === "before" ? null : loggedText(member, i18n);

  return (
    // O-39: every participant opens their profile.
    <ScalePressable
      pressedScale={0.99}
      onPress={() => router.push({ pathname: "/profile", params: { id: member.userId } })}
      accessibilityRole="button"
      accessibilityLabel={name}
      style={[styles.member, { borderBottomColor: theme.line }]}
    >
      <Avatar personId={member.userId} name={name} size={44} faded={home || absent} />
      <View style={styles.flex}>
        <Text variant="h3">{me ? `${name} (${i18n.t("crew.you")})` : name}</Text>
        <View style={styles.tags}>
          {absent ? <Tag label={member.response === "declined" ? i18n.t("live.notGoing") : i18n.t("live.invited")} /> : null}
          {home ? <Tag label={i18n.t("live.homeSafe")} tone="ok" icon="home" /> : null}
          {member.designatedDriver && !absent ? <Tag label={i18n.t("live.driver")} tone="water" icon="car" /> : null}
          {on && member.unwellAt && !home ? <Tag label={i18n.t("unwell.tag")} tone="danger" /> : null}
          {on && member.batteryLow && !home ? (
            <Tag
              label={member.batteryLowAt ? i18n.t("live.batterySince", { time: formatClock(member.batteryLowAt, i18n.language, preferences.hourCycle) }) : i18n.t("live.battery")}
              tone="danger"
              icon="battery"
            />
          ) : null}
          {trend === "up" ? <Tag label={i18n.t("live.speedingUp")} tone="amber" /> : trend === "down" ? <Tag label={i18n.t("live.slowingDown")} /> : null}
          {member.quiet && !me && !member.batteryLow ? <Tag label={i18n.t("live.quiet", { duration: formatDuration(silenceMs(member, now), i18n.language) })} tone="amber" icon="clock" /> : null}
          {logged ? <Text variant="small">{logged}</Text> : null}
          {member.venue ? <Text variant="small">{i18n.t("live.atVenue", { venue: member.venue.name })}</Text> : null}
        </View>
      </View>
      {/* A missing level is worth a word only for someone who drank, and only to those the server shows levels to. */}
      {absent || !on ? null : member.bac === null ? (
        seesLevels && member.drinks > 0 ? <Text variant="small">{i18n.t("live.noBac")}</Text> : null
      ) : (
        <View style={styles.bac}>
          <Numeral size={30} color={bacTextColor(member.bac, rules.limitBlood, theme)}>
            {formatBacValue(member.bac, preferences.bacUnit, breathRatio(rules), i18n.locale)}
          </Numeral>
          {member.trend === "rising" ? <Text variant="tab">{i18n.t("live.rising")}</Text> : member.trend === "falling" ? <Text variant="tab">{i18n.t("live.falling")}</Text> : null}
        </View>
      )}
    </ScalePressable>
  );
}

/** Somebody just came in: felt in the hand that holds the code up, and said aloud to a screen reader. */
function useArrivals(live: LiveMember[] | undefined, me: string | undefined): void {
  const i18n = useT();
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!live) return;
    const going = live.filter((m) => m.response === "going");
    const came = seen.current ? going.filter((m) => m.userId !== me && !seen.current!.has(m.userId)) : [];
    seen.current = new Set(going.map((m) => m.userId));
    if (!came.length) return;
    haptic.confirmed();
    AccessibilityInfo.announceForAccessibility(came.map((m) => i18n.t("live.arrived", { name: m.displayName })).join(" "));
  }, [live, me, i18n]);
}

type Movement = { userId: string; name: string; at: number; kind: "arrived" | "home" };

/** O-37: arrivals and departures of the night, newest first. */
function Movements({ members, crewId }: { members: LiveMember[]; crewId?: string }) {
  const i18n = useT();
  const nameOf = useCrewNames(crewId);
  const hourCycle = useAppStore((state) => state.preferences.hourCycle);
  const list: Movement[] = [];
  for (const m of members) {
    if (m.arrivedAt) list.push({ userId: m.userId, name: nameOf(m.userId, m.displayName), at: m.arrivedAt, kind: "arrived" });
    if (m.homeSafeAt) list.push({ userId: m.userId, name: nameOf(m.userId, m.displayName), at: m.homeSafeAt, kind: "home" });
  }
  list.sort((a, b) => b.at - a.at);
  return (
    <View style={styles.feed}>
      <Text variant="label">{i18n.t("live.movements")}</Text>
      {list.slice(0, 12).map((item) => (
        <View key={`${item.kind}-${item.userId}`} style={styles.feedRow}>
          <Numeral size={22}>{formatClock(item.at, i18n.language, hourCycle)}</Numeral>
          <Text style={styles.flex}>{i18n.t(item.kind === "arrived" ? "live.arrived" : "live.wentHome", { name: item.name })}</Text>
        </View>
      ))}
    </View>
  );
}

const lastSeen = (m: LiveMember) => Boolean(m.batteryLow && m.lastKnown) && m.homeSafeAt === null;

/** QOL-10: where a phone that ran low was last seen, when its owner shared their position. */
function LastKnown({ members, crewId }: { members: LiveMember[]; crewId?: string }) {
  const i18n = useT();
  const nameOf = useCrewNames(crewId);
  const hourCycle = useAppStore((state) => state.preferences.hourCycle);
  const known = members.filter(lastSeen);
  return (
    <View style={styles.feed}>
      {known.map((m) => (
        <Button
          key={m.userId}
          label={i18n.t("live.lastKnownOf", { name: nameOf(m.userId, m.displayName), time: formatClock(m.lastKnown!.at, i18n.language, hourCycle) })}
          icon="pin"
          variant="outline"
          height={48}
          onPress={() => void Linking.openURL(mapUrl(m.lastKnown!))}
        />
      ))}
    </View>
  );
}

/** N-29: the creator or a crew admin sets how long a silence lasts before the party is told. */
function QuietSetting({ partyId, minutes }: { partyId: string; minutes: number }) {
  const i18n = useT();
  const [value, setValue] = useState(minutes);
  useEffect(() => setValue(minutes), [minutes]);
  useEffect(() => {
    if (value === minutes) return;
    // Held steps settle first; one request once the finger is up.
    const timer = setTimeout(() => void setQuietAfter(partyId, value).catch(showFailure(i18n)), 700);
    return () => clearTimeout(timer);
  }, [value, minutes, partyId]);
  return (
    <View style={styles.feed}>
      <Text variant="label">{i18n.t("live.quietAfter")}</Text>
      <Stepper
        value={value}
        min={15}
        max={240}
        step={15}
        unit={i18n.t("live.minutes")}
        size={34}
        onChange={setValue}
        decreaseLabel={i18n.t("live.quietSooner")}
        increaseLabel={i18n.t("live.quietLater")}
      />
    </View>
  );
}

export default function LiveScreen() {
  const i18n = useT();
  const { id, code } = useLocalSearchParams<{ id: string; code?: string }>();
  const live = useCrewData((state) => (id ? state.live[id] : undefined));
  const party = useCrewData((state) => state.parties.find((p) => p.id === id));
  const me = useSession((state) => state.session?.userId);
  const hourCycle = useAppStore((state) => state.preferences.hourCycle);
  const refreshMs = useEcoInterval(REFRESH_MS);
  const share = useLiveShare();
  const canKeep = useCanKeep(id);
  const crewRole = useCrewData((state) => state.crews.find((c) => c.id === party?.crewId)?.role);
  const now = useNow(30_000);
  const [gone, setGone] = useState(false);

  useArrivals(live?.members, me);
  // The people already there when the screen opens are simply there; only who comes in later fades in.
  const listShown = useRef(false);
  const loaded = live !== undefined;
  useEffect(() => {
    if (!loaded) return;
    listShown.current = true;
    // Asked for once: hiding the code, then coming back, must not open it again.
    if (code) router.setParams({ code: undefined });
  }, [loaded, code]);

  useEffect(() => {
    if (id) void markPartyLaunched(id).catch(() => undefined);
  }, [id]);

  useEffect(() => {
    if (!id) return;
    setGone(false);
    const refresh = () =>
      void refreshLiveParty(id).catch((error: unknown) => {
        // O-40: called off while its notification waited. Without network, what is on the phone stays.
        if (error instanceof ApiError && error.failure.kind === "http" && error.failure.status === 404) setGone(true);
      });
    refresh();
    const timer = setInterval(refresh, refreshMs);
    return () => clearInterval(timer);
  }, [id, refreshMs]);

  if (!id || gone)
    return (
      <Screen back brand title={party?.name || i18n.t("live.title")} withToasts>
        <Text>{i18n.t("live.gone")}</Text>
      </Screen>
    );
  const can = party ? planActions(party, { me, crewRole }, now) : null;
  const mine = live?.members.find((m) => m.userId === me);
  const ended = party ? party.closedAt !== null || party.endsAt < now : live ? !live.party.live && live.party.closedAt !== null : false;
  const stage: NightStage = ended || live?.party.closedAt != null ? "closed" : (party?.startsAt ?? 0) > now ? "before" : "on";
  // Going first, then by name; people at home sink to the bottom.
  const members = [...(live?.members ?? [])].sort((a, b) => {
    const rank = (m: LiveMember) => (m.response !== "going" ? 2 : m.homeSafeAt !== null ? 1 : 0);
    return rank(a) - rank(b) || a.displayName.localeCompare(b.displayName, i18n.locale);
  });

  const others = members.filter((m) => m.userId !== me && m.response === "going").length;
  // Without a crew anyone there brings a friend in; a crew's party opens to outsiders by its crew.
  const canInvite = !!party && !ended && party.myResponse === "going" && (party.withoutCrew === true || (party.withoutCrew === false && !party.guest));

  // Nothing left to answer once I am there. Whoever scanned the code of a night going on said it already.
  const asksAnswer = !!party && !ended && !(party.live && party.myArrivedAt) && !(party.withoutCrew && stage === "on" && party.myResponse === "going");

  const toggle = (status: { homeSafe?: boolean; designatedDriver?: boolean }) => {
    haptic.select();
    setPartyStatus(id, status).catch(showFailure(i18n));
  };

  const reopen = () => void reopenParty(id).then(() => haptic.confirmed()).catch(showFailure(i18n));
  const end = async () => {
    const ok = await confirmAction({ title: i18n.t("live.closeConfirm", { party: party?.name ?? "" }), confirmLabel: i18n.t("live.close"), cancelLabel: i18n.t("live.closeKeep") });
    if (!ok) return;
    try {
      await closeParty(id);
      showToast({ message: i18n.t("live.closed"), ...(can?.undoClose ? { action: { label: i18n.t("common.undo"), onPress: reopen } } : {}) });
    } catch (error) {
      showFailure(i18n)(error);
    }
  };
  const callOff = async () => {
    const ok = await confirmAction({ title: i18n.t("live.cancelConfirm", { party: party?.name ?? "" }), confirmLabel: i18n.t("live.cancel"), cancelLabel: i18n.t("live.cancelKeep") });
    if (!ok) return;
    try {
      await cancelParty(id);
      showToast({ message: i18n.t("live.cancelled") });
      if (router.canGoBack()) router.back();
      else router.replace("/(tabs)/crew");
    } catch (error) {
      showFailure(i18n)(error);
    }
  };

  return (
    <Screen back brand title={party?.name || live?.party.name || i18n.t("live.title")} withToasts>
      {party && party.startsAt > now ? <Text variant="h3">{formatDayTime(party.startsAt, i18n, hourCycle)}</Text> : null}
      {live && stage === "on" ? <Text variant="small">{i18n.t("live.updated", { time: formatClock(live.fetchedAt, i18n.language, hourCycle) })}</Text> : null}
      {/* Above the people: each one who comes in would push it from under the next camera. */}
      {canInvite && live ? <PartyCode party={party} startOpen={code === "1" || (others === 0 && party.withoutCrew === true)} /> : null}
      {asksAnswer ? <PartyAnswer party={party} title={party.name || i18n.t("live.title")} /> : null}
      <View>
        {members.map((member) => (
          <Animated.View key={member.userId} {...(listShown.current ? { entering: FadeIn.duration(duration.enter) } : {})} layout={LinearTransition.duration(duration.reorder).easing(easings.reorder)}>
            <MemberRow member={member} me={member.userId === me} crewId={live?.party.crewId} stage={stage} seesLevels={mine?.response === "going"} />
          </Animated.View>
        ))}
      </View>
      {/* Someone coming in moves the rest down, never in one jump. */}
      <Animated.View layout={LinearTransition.duration(duration.reorder).easing(easings.reorder)} style={styles.below}>
      {party ? <PartyPlaceRow party={party} /> : null}
      {members.some(lastSeen) ? <LastKnown members={members} crewId={live?.party.crewId} /> : null}
      {members.some((m) => m.arrivedAt || m.homeSafeAt) ? <Movements members={members} crewId={live?.party.crewId} /> : null}
      {party && can?.close ? <QuietSetting partyId={id} minutes={party.quietAfterMinutes ?? 45} /> : null}
      {mine && mine.response === "going" && live?.party.live ? (
        <Panel>
          {/* The host is home already. */}
          {party && hostsAtHome(party, me) && !mine.homeSafeAt ? null : (
            <Button
              label={mine.homeSafeAt ? i18n.t("live.imNotHome") : i18n.t("live.imHome")}
              icon="home"
              // Not the main button: it is on screen from the first minute, and tells everyone I left.
              variant="secondary"
              height={64}
              onPress={() => toggle({ homeSafe: !mine.homeSafeAt })}
            />
          )}
          <View style={styles.switchRow}>
            <Text style={styles.flex}>{i18n.t("live.imDriver")}</Text>
            <Switch value={mine.designatedDriver} onValueChange={(on) => toggle({ designatedDriver: on })} accessibilityLabel={i18n.t("live.imDriver")} />
          </View>
          <View style={styles.switchRow}>
            <View style={styles.flex}>
              <Text>{i18n.t("live.shareLocation")}</Text>
              <Text variant="small">
                {share.error === "denied" || share.error === "blocked"
                  ? i18n.t("live.shareLocationDenied")
                  : share.partyId === id && share.lastSentAt
                    ? i18n.t("live.shareLocationOn", { time: formatClock(share.lastSentAt, i18n.language, hourCycle) })
                    : i18n.t(party?.withoutCrew ? "live.shareLocationHintParty" : "live.shareLocationHint")}
              </Text>
            </View>
            <Switch
              value={share.partyId === id}
              onValueChange={(on) => {
                haptic.select();
                void (on ? startSharing(id) : stopSharing());
              }}
              accessibilityLabel={i18n.t("live.shareLocation")}
            />
          </View>
          {share.error === "blocked" ? <OpenSettingsButton /> : null}
          <Button label={i18n.t("goingHome.open")} icon="car" variant="outline" height={48} onPress={() => router.push({ pathname: "/home", params: { id } })} />
        </Panel>
      ) : null}
      {can?.move ? <Button label={i18n.t("live.move")} icon="clock" variant="secondary" height={52} onPress={() => router.push({ pathname: "/new-party", params: { partyId: id } })} /> : null}
      {can?.cancel ? <Button label={i18n.t("live.cancel")} variant="outline" height={48} onPress={() => void callOff()} /> : null}
      {can?.close ? <Button label={i18n.t("live.close")} variant="outline" height={48} onPress={() => void end()} /> : null}
      {can?.reopen ? <Button label={i18n.t("live.reopen")} variant="secondary" height={52} onPress={reopen} /> : null}
      {ended ? (
        // JOY-09: once the party is over, the photo strip is offered right here.
        <Panel>
          <Text>{i18n.t("strip.ended")}</Text>
          <Button label={i18n.t("strip.open")} icon="x:film" height={52} onPress={() => router.push({ pathname: "/photo-strip", params: { partyId: id } })} />
          <Button label={i18n.t("strip.seeRecap")} variant="outline" height={48} onPress={() => router.push({ pathname: "/recap", params: { id } })} />
        </Panel>
      ) : null}
      {canKeep ? <KeepGroup partyId={id} /> : null}
      {/* COM-05: the hosts can open the party at one of the crew's bars. */}
      {party?.host && !party.guest && !party.withoutCrew && !ended ? <OpenPartyPanel partyId={id} /> : null}
      {/* COM-08, O-77: a party (its name, its notes) can go to the crew's admins. */}
      {party?.createdBy === me ? null : <ReportPanel targetKind="party" targetId={id} compact />}
      {stage === "on" ? <Text variant="disclaimer">{i18n.t("party.notice")}</Text> : null}
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  below: { gap: space.sectionGap },
  member: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingVertical: 10, borderBottomWidth: 1 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center", marginTop: 4 },
  bac: { alignItems: "flex-end", gap: 2 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
  feed: { gap: 8 },
  feedRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 32 },
});
