import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn, LinearTransition, ZoomIn } from "react-native-reanimated";
import { duration, radius } from "@crew/design-tokens";
import { MISSION_MIN_PLAYERS } from "@crew/games";
import { useCrewNames } from "@/crew/names";
import { useComputedGameUi } from "@/games/hooks";
import { personTones } from "@/games/scene/colours";
import { useT } from "@/i18n";
import type { MessageKey } from "@/i18n/types";
import { easings } from "@/motion/easing";
import { haptic } from "@/motion/haptics";
import { INK, MISSIONS, NO } from "@/night/colours";
import { SecretEnvelope } from "@/night/SecretEnvelope";
import { usePartyPage } from "@/night/usePartyPage";
import { Winner } from "@/night/Winner";
import { onScreen } from "@/notify/onScreen";
import { useCrewData } from "@/server/crewData";
import { fetchMissions, missionAction, openMissions, type MissionAction, type MissionPlayerView, type MissionRound } from "@/server/nightData";
import { useSession } from "@/server/session";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { confirmAction } from "@/ui/confirm";
import { Icon } from "@/ui/Icon";
import { Loading } from "@/ui/Loading";
import { Screen } from "@/ui/Screen";
import { Numeral, Text } from "@/ui/Text";
import { useTheme } from "@/theme";

/** N-41: secret missions, one phone each, for the whole evening. */
export default function MissionsScreen() {
  const { partyId } = useLocalSearchParams<{ partyId: string }>();
  const i18n = useT();
  const ui = useComputedGameUi();
  const me = useSession((state) => state.session?.userId);
  const crewId = useCrewData((state) => state.parties.find((p) => p.id === partyId)?.crewId ?? state.live[partyId]?.party.crewId);
  const crewName = useCrewNames(crewId);
  const { data, busy, problem, load, act } = usePartyPage(useCallback(() => fetchMissions(partyId), [partyId]));
  const [holding, setHolding] = useState(false);
  // The crown drops only for a round that was running on this very screen.
  const watched = useRef<string | null>(null);

  const round = data?.round ?? null;
  if (round?.status === "on") watched.current = round.id;
  const nameOf = (person: { userId: string; name: string }) => crewName(person.userId, person.name);
  const missionText = (mission: number | null) => (mission === null ? "" : i18n.t(`night.missions.list.m${mission}` as MessageKey));
  const send = (body: MissionAction) => {
    if (!round) return;
    if (body.action === "answer" || body.action === "claim" || body.action === "start") haptic.confirmed();
    else haptic.select();
    void act(() => missionAction(round.id, body), true);
  };
  const open = () => {
    haptic.confirmed();
    void act(() => openMissions(partyId), true);
  };
  const ask = async (title: string, confirmLabel: string, action: "leave" | "stop", body?: string) => {
    if (await confirmAction({ title, ...(body ? { body } : {}), confirmLabel, cancelLabel: i18n.t("common.back"), destructive: true, large: ui.big })) send({ action });
  };

  useFocusEffect(useCallback(() => onScreen(`/missions?partyId=${partyId}`), [partyId]));
  const mine = round?.me ?? null;
  const meIn = !!round?.players.some((p) => p.userId === me && p.outAt === null);
  const missing = round ? MISSION_MIN_PLAYERS - round.players.length : 0;

  return (
    <Screen back title={i18n.t("night.missions.title")} withToasts onRefresh={load} scrollEnabled={!holding}>
      {data === null ? <Loading problem={problem} onRetry={load} rows={3} /> : null}

      {data && !round ? (
        <>
          <Rules big={ui.big} />
          <Button label={i18n.t("night.missions.open")} icon="x:mask" height={ui.action} loading={busy} onPress={open} />
        </>
      ) : null}

      {round?.status === "lobby" ? (
        <>
          <Rules big={ui.big} />
          <Seats players={round.players} nameOf={nameOf} />
          {meIn ? (
            <>
              <Button
                label={missing > 0 ? i18n.plural("night.missions.need", missing) : i18n.t("night.missions.deal")}
                icon={missing > 0 ? "users" : "x:mask"}
                height={ui.action}
                disabled={missing > 0}
                loading={busy}
                onPress={() => send({ action: "start" })}
              />
              <Button label={i18n.t("night.missions.leave")} variant="outline" height={ui.secondary} onPress={() => send({ action: "leave" })} />
            </>
          ) : (
            <Button label={i18n.t("night.missions.join")} icon="check" height={ui.action} loading={busy} onPress={() => send({ action: "join" })} />
          )}
        </>
      ) : null}

      {round?.status === "on" && mine?.caughtBy ? (
        <Caught
          title={i18n.t("night.missions.claimed", { name: nameOf(mine.caughtBy) })}
          hunter={{ userId: mine.caughtBy.userId, name: nameOf(mine.caughtBy) }}
          mission={missionText(mine.caughtBy.mission)}
          big={ui.big}
          busy={busy}
          answer={(caught) => send({ action: "answer", caught })}
        />
      ) : null}

      {round?.status === "on" && meIn && mine?.target ? (
        <>
          <SecretEnvelope
            // A new target is a new envelope, sealed.
            key={`${mine.target.userId}-${mine.mission}`}
            target={{ userId: mine.target.userId, name: nameOf(mine.target) }}
            mission={missionText(mine.mission)}
            targetLabel={i18n.t("night.missions.target")}
            hint={i18n.t("night.missions.hold")}
            secretLabel={i18n.t("night.missions.secret")}
            big={ui.big}
            onHold={setHolding}
          />
          {mine.claimedAt !== null ? (
            <Animated.View entering={FadeIn.duration(duration.enter).easing(easings.out)} style={[styles.pending, { backgroundColor: MISSIONS.wall }]}>
              <Icon name="clock" color={MISSIONS.band} />
              <Text variant="h3" color={MISSIONS.band} style={styles.flex}>
                {i18n.t("night.missions.pending")}
              </Text>
              <Button label={i18n.t("night.missions.tooSoon")} tones={{ bg: MISSIONS.band, fg: INK }} height={ui.big ? 56 : 40} onPress={() => send({ action: "unclaim" })} />
            </Animated.View>
          ) : (
            <>
              <Button label={i18n.t("night.missions.done")} icon="check" height={ui.action} loading={busy} onPress={() => send({ action: "claim" })} />
              {mine.swapped ? null : <Button label={i18n.t("night.missions.swap")} icon="x:refresh" variant="outline" height={ui.secondary} onPress={() => send({ action: "swap" })} />}
            </>
          )}
        </>
      ) : null}

      {round?.status === "on" && !meIn ? <Aside round={round} me={me} nameOf={nameOf} /> : null}

      {round?.status === "over" ? <Over round={round} fresh={watched.current === round.id} nameOf={nameOf} /> : null}

      {round && round.status !== "lobby" ? <Board round={round} me={me} nameOf={nameOf} /> : null}

      {round?.status === "over" ? <Button label={i18n.t("night.missions.again")} icon="x:mask" height={ui.action} loading={busy} onPress={open} /> : null}
      {round?.status === "on" && meIn ? (
        <Button label={i18n.t("night.missions.quit")} variant="outline" height={ui.secondary} onPress={() => void ask(i18n.t("night.missions.quitConfirm"), i18n.t("night.missions.quit"), "leave", i18n.t("night.missions.quitBody"))} />
      ) : null}
      {round && round.status !== "over" && round.createdBy === me ? (
        <Button label={i18n.t("night.missions.stop")} variant="outline" height={ui.secondary} onPress={() => void ask(i18n.t("night.missions.stopConfirm"), i18n.t("night.missions.stop"), "stop")} />
      ) : null}
    </Screen>
  );
}

/** The game in three lines, each with its drawing: nobody can guess these rules from a button. */
function Rules({ big }: { big: boolean }) {
  const i18n = useT();
  const steps = [
    { icon: "x:target" as const, text: i18n.t("night.missions.rule1") },
    { icon: "x:mask" as const, text: i18n.t("night.missions.rule2") },
    { icon: "crown" as const, text: i18n.t("night.missions.rule3") },
  ];
  return (
    <View style={[styles.rules, { backgroundColor: MISSIONS.band, borderBottomColor: MISSIONS.edge }]}>
      {steps.map((step, i) => (
        <Animated.View key={step.icon} entering={FadeIn.delay(i * 90).duration(duration.enter).easing(easings.out)} style={styles.rule}>
          <View style={[styles.disc, { backgroundColor: MISSIONS.wall }]}>
            <Icon name={step.icon} size={22} color={MISSIONS.band} />
          </View>
          <Text variant="h3" color={INK} style={[styles.flex, big ? styles.bigText : null]}>
            {step.text}
          </Text>
        </Animated.View>
      ))}
    </View>
  );
}

interface NameOf {
  nameOf: (person: { userId: string; name: string }) => string;
}

function Seats({ players, nameOf }: { players: readonly MissionPlayerView[] } & NameOf) {
  return (
    <View style={styles.seats}>
      {players.map((p) => (
        <Animated.View key={p.userId} entering={ZoomIn.duration(duration.pop).easing(easings.overshoot)} layout={LinearTransition.duration(duration.toggle)} style={styles.seat}>
          <Avatar personId={p.userId} name={nameOf(p)} size={56} />
          <Text variant="tag" align="center" numberOfLines={1}>
            {nameOf(p)}
          </Text>
        </Animated.View>
      ))}
    </View>
  );
}

/** Someone says they had me. Only I can tell, so it comes before everything else on the page. */
function Caught({ title, hunter, mission, big, busy, answer }: { title: string; hunter: { userId: string; name: string }; mission: string; big: boolean; busy: boolean; answer: (caught: boolean) => void }) {
  const i18n = useT();
  return (
    <Animated.View entering={ZoomIn.duration(duration.pop).easing(easings.overshoot)} style={[styles.caught, { backgroundColor: NO.wall }]} accessibilityLiveRegion="assertive">
      <View style={styles.rule}>
        <Avatar personId={hunter.userId} name={hunter.name} size={52} />
        <Text variant="h3" color="#FFFFFF" style={styles.flex}>
          {title}
        </Text>
      </View>
      <Text variant="h2" color="#FFFFFF" style={big ? styles.bigText : undefined}>
        {mission}
      </Text>
      <View style={big ? styles.column : styles.pair}>
        <Button label={i18n.t("night.missions.yes")} height={big ? 72 : 56} style={big ? undefined : styles.flex} loading={busy} onPress={() => answer(true)} />
        <Button label={i18n.t("night.missions.no")} tones={{ bg: NO.dock, fg: "#FFFFFF" }} height={big ? 72 : 56} style={big ? undefined : styles.flex} disabled={busy} onPress={() => answer(false)} />
      </View>
    </Animated.View>
  );
}

/** Out of the round, or never in it. */
function Aside({ round, me, nameOf }: { round: MissionRound; me: string | undefined } & NameOf) {
  const i18n = useT();
  const mine = round.players.find((p) => p.userId === me);
  const by = mine?.outBy ? round.players.find((p) => p.userId === mine.outBy) : undefined;
  return (
    <View style={[styles.pending, { backgroundColor: MISSIONS.wall }]}>
      <Icon name={by ? "x:mask" : "clock"} color={MISSIONS.band} />
      <Text variant="h3" color={MISSIONS.band} style={styles.flex}>
        {by ? i18n.t("night.missions.outBy", { name: nameOf(by) }) : mine ? i18n.t("night.missions.outAlone") : i18n.t("night.missions.watching")}
      </Text>
    </View>
  );
}

function Over({ round, fresh, nameOf }: { round: MissionRound; fresh: boolean } & NameOf) {
  const i18n = useT();
  const winner = round.players.find((p) => p.userId === round.winnerId);
  if (!winner) return <Text variant="h2">{i18n.t("night.missions.over")}</Text>;
  return (
    <Winner title={i18n.t("night.missions.winner", { name: nameOf(winner) })} tones={personTones(winner.userId)} fresh={fresh}>
      <Avatar personId={winner.userId} name={nameOf(winner)} size={76} />
    </Winner>
  );
}

/** Everyone, those still in first, then by missions done. */
function Board({ round, me, nameOf }: { round: MissionRound; me: string | undefined } & NameOf) {
  const i18n = useT();
  const theme = useTheme();
  const ink = theme.name === "light" ? MISSIONS.wall : MISSIONS.band;
  const players = [...round.players].sort((a, b) => Number(b.userId === round.winnerId) - Number(a.userId === round.winnerId) || Number(a.outAt !== null) - Number(b.outAt !== null) || b.hits - a.hits);
  return (
    <View>
      {players.map((p) => {
        const out = p.outAt !== null;
        return (
          <Animated.View key={p.userId} layout={LinearTransition.duration(duration.reorder).easing(easings.reorder)} style={[styles.line, { borderBottomColor: theme.line }]}>
            <Avatar personId={p.userId} name={nameOf(p)} size={40} faded={out} />
            <View style={styles.flex}>
              <Text variant="h3" color={out ? theme.textMuted : undefined}>
                {p.userId === me ? `${nameOf(p)} (${i18n.t("crew.you")})` : nameOf(p)}
              </Text>
              {out && round.status === "on" ? <Text variant="small">{i18n.t("night.missions.gone")}</Text> : null}
            </View>
            {p.hits ? (
              <View style={styles.hits} accessible accessibilityLabel={i18n.plural("night.missions.hits", p.hits)}>
                <Numeral size={28} color={ink}>
                  {String(p.hits)}
                </Numeral>
                <Icon name="x:mask" size={20} color={ink} />
              </View>
            ) : null}
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  rules: { borderRadius: radius.sheet, borderBottomWidth: 6, padding: 18, gap: 14 },
  rule: { flexDirection: "row", alignItems: "center", gap: 12 },
  disc: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  bigText: { fontSize: 24, lineHeight: 30 },
  seats: { flexDirection: "row", flexWrap: "wrap", gap: 12, justifyContent: "center" },
  seat: { width: 72, alignItems: "center", gap: 4 },
  pending: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10, borderRadius: radius.button, padding: 14 },
  caught: { borderRadius: radius.sheet, padding: 18, gap: 14 },
  pair: { flexDirection: "row", gap: 10 },
  column: { gap: 10 },
  line: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, borderBottomWidth: 1 },
  hits: { flexDirection: "row", alignItems: "center", gap: 6 },
});
