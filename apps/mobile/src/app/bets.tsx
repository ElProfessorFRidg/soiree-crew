import { useLocalSearchParams } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn, LinearTransition, ZoomIn } from "react-native-reanimated";
import { UI_LEVEL_ENTRY } from "@crew/bac";
import { duration, radius } from "@crew/design-tokens";
import { penaltyOffer } from "@crew/games";
import { Field } from "@/crew/Field";
import { useCrewNames } from "@/crew/names";
import { useComputedGameUi, type GameUi } from "@/games/hooks";
import { useGameT } from "@/games/i18n";
import { useT } from "@/i18n";
import { formatClock, formatDuration, formatHours } from "@/i18n/format";
import { easings } from "@/motion/easing";
import { haptic } from "@/motion/haptics";
import { BETS, INK, NO } from "@/night/colours";
import { usePartyPage } from "@/night/usePartyPage";
import { useCrewData, type LiveMember } from "@/server/crewData";
import { betAction, createBet, fetchBets, type Bet, type BetWindow } from "@/server/nightData";
import { useSession } from "@/server/session";
import { useNow } from "@/state/hooks";
import { newId, useAppStore } from "@/state/store";
import { useTheme } from "@/theme";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { confirmAction } from "@/ui/confirm";
import { Chip } from "@/ui/controls";
import { EmptyState } from "@/ui/EmptyState";
import { Icon } from "@/ui/Icon";
import { Loading } from "@/ui/Loading";
import { ScalePressable } from "@/ui/Pressable";
import { Screen } from "@/ui/Screen";
import { Sheet } from "@/ui/Sheet";
import { Stepper } from "@/ui/Stepper";
import { Numeral, Text } from "@/ui/Text";

const NOBODY: readonly LiveMember[] = [];
const WINDOWS: readonly BetWindow[] = [15, 60, 180, null];
const FACES = 5;

/** N-42: bets between the people at a party. The stake is sips or a forfeit, never money. */
export default function BetsScreen() {
  const { partyId } = useLocalSearchParams<{ partyId: string }>();
  const i18n = useT();
  const ui = useComputedGameUi();
  const { data, busy, problem, load, act } = usePartyPage(useCallback(() => fetchBets(partyId), [partyId]));
  const [writing, setWriting] = useState(false);
  const closed = useCrewData((state) => (state.parties.find((p) => p.id === partyId)?.closedAt ?? state.live[partyId]?.party.closedAt ?? null) !== null);

  const bets = data?.bets ?? [];
  return (
    <Screen
      back
      title={i18n.t("night.bets.title")}
      withToasts
      onRefresh={load}
      footer={data && !closed ? <Button label={i18n.t("night.bets.new")} icon="plus" height={ui.action} onPress={() => setWriting(true)} /> : undefined}
    >
      {data === null ? <Loading problem={problem} onRetry={load} rows={3} /> : null}
      {data && !bets.length ? <EmptyState icon="x:target" text={i18n.t("night.bets.empty")} /> : null}
      {bets.map((bet) => (
        <Animated.View key={bet.id} layout={LinearTransition.duration(duration.reorder).easing(easings.reorder)}>
          <BetCard bet={bet} partyId={partyId} ui={ui} busy={busy} over={closed} act={act} />
        </Animated.View>
      ))}
      <NewBet
        visible={writing}
        ui={ui}
        onClose={() => setWriting(false)}
        submit={async (bet) => {
          const done = await act(() => createBet(partyId, bet));
          if (done) {
            haptic.confirmed();
            setWriting(false);
          }
          return done;
        }}
      />
    </Screen>
  );
}

interface CardProps {
  bet: Bet;
  partyId: string;
  ui: GameUi;
  busy: boolean;
  /** The party is closed: nobody bets any more, but a result can still come. */
  over: boolean;
  act: (action: () => Promise<unknown>) => Promise<boolean>;
}

function BetCard({ bet, partyId, ui, busy, over, act }: CardProps) {
  const i18n = useT();
  const g = useGameT();
  const theme = useTheme();
  const now = useNow(30_000);
  const me = useSession((state) => state.session?.userId);
  const hourCycle = useAppStore((state) => state.preferences.hourCycle);
  const [calling, setCalling] = useState(false);
  const mine = bet.picks.find((p) => p.userId === me);
  const settled = bet.settledAt !== null;
  const open = !settled && !over && (bet.closesAt === null || bet.closesAt > now);
  const sideText = (side: boolean) => i18n.t(side ? "night.bets.yes" : "night.bets.no");

  const pick = async (side: boolean) => {
    haptic.select();
    const sure = await confirmAction({ title: i18n.t("night.bets.confirm", { side: sideText(side) }), body: bet.question, confirmLabel: i18n.t("night.bets.pick", { side: sideText(side) }), cancelLabel: i18n.t("common.back"), destructive: false, large: ui.big });
    if (sure && (await act(() => betAction(bet.id, { action: "pick", side })))) haptic.confirmed();
  };
  const call = (outcome: boolean) => {
    haptic.confirmed();
    setCalling(false);
    void act(() => betAction(bet.id, { action: "call", outcome }));
  };

  // The side with more people takes more room, never so much that the other cannot be read.
  const yes = bet.picks.filter((p) => p.side).length;
  const share = bet.picks.length ? Math.min(0.64, Math.max(0.36, yes / bet.picks.length)) : 0.5;
  return (
    <View style={[styles.card, { backgroundColor: theme.surface }]}>
      <Text variant="h2">{bet.question}</Text>
      <View style={styles.sides}>
        {[true, false].map((side) => {
          const tones = side ? BETS : NO;
          const people = bet.picks.filter((p) => p.side === side);
          const lost = settled && bet.outcome !== side;
          return (
            <Animated.View key={String(side)} layout={LinearTransition.duration(duration.progress).easing(easings.out)} style={{ flex: side ? share : 1 - share }}>
              <ScalePressable
                disabled={!open || !!mine || busy}
                accessibilityRole="button"
                accessibilityState={{ selected: mine?.side === side, disabled: !open || !!mine }}
                accessibilityLabel={`${sideText(side)}. ${people.map((p) => p.name).join(", ")}`}
                onPress={() => void pick(side)}
                style={[styles.side, { minHeight: ui.big ? 112 : 88, backgroundColor: tones.band, borderBottomColor: tones.edge }, lost ? styles.lost : !settled && mine && mine.side !== side ? styles.other : null]}
              >
                <View style={styles.sideHead}>
                  <Numeral size={ui.big ? 40 : 32} color={INK}>
                    {sideText(side)}
                  </Numeral>
                  {settled && bet.outcome === side ? (
                    <Animated.View entering={ZoomIn.duration(duration.crownDrop).easing(easings.overshoot)}>
                      <Icon name="crown" size={24} color={INK} />
                    </Animated.View>
                  ) : mine?.side === side ? (
                    <Icon name="check" size={22} color={INK} />
                  ) : null}
                </View>
                <View style={styles.faces}>
                  {people.slice(0, FACES).map((p, i) => (
                    <Animated.View key={p.userId} entering={ZoomIn.duration(duration.pop).easing(easings.overshoot)} style={i ? styles.overlap : null}>
                      <Avatar personId={p.userId} name={p.name} size={28} ring={tones.band} />
                    </Animated.View>
                  ))}
                  {people.length > FACES ? (
                    <Text variant="tag" color={INK}>
                      +{people.length - FACES}
                    </Text>
                  ) : null}
                </View>
              </ScalePressable>
            </Animated.View>
          );
        })}
      </View>

      {settled ? (
        <Losers bet={bet} partyId={partyId} over={over} />
      ) : (
        <View style={styles.foot}>
          <Text variant="h3" style={styles.flex}>
            {g.plural("penalty.sipsOrForfeit", bet.stake)}
          </Text>
          <Text variant="small">{open ? (bet.closesAt === null ? "" : i18n.t("night.bets.until", { time: formatClock(bet.closesAt, i18n.language, hourCycle) })) : i18n.t("night.bets.closed")}</Text>
        </View>
      )}

      {/* Still there once the party is over: "home before 3" is only known then. */}
      {!settled && bet.picks.length ? (
        calling ? (
          <Animated.View entering={FadeIn.duration(duration.toggle)} style={styles.calls}>
            <Button label={i18n.t("night.bets.itWas", { side: sideText(true).toLocaleLowerCase(i18n.locale) })} variant="secondary" height={ui.secondary} style={styles.flex} disabled={busy} onPress={() => call(true)} />
            <Button label={i18n.t("night.bets.itWas", { side: sideText(false).toLocaleLowerCase(i18n.locale) })} variant="secondary" height={ui.secondary} style={styles.flex} disabled={busy} onPress={() => call(false)} />
          </Animated.View>
        ) : (
          <View style={styles.foot}>
            {bet.myCall !== null ? (
              <Text variant="small" style={styles.flex}>
                {i18n.t("night.bets.oneMore")}
              </Text>
            ) : null}
            <Button label={i18n.t("night.bets.result")} icon="flag" variant="outline" height={ui.big ? 56 : 44} style={bet.myCall === null ? styles.flex : undefined} onPress={() => setCalling(true)} />
          </View>
        )
      ) : null}
      {!settled && !over && bet.createdBy === me && bet.picks.every((p) => p.userId === me) ? (
        <Button label={i18n.t("night.bets.cancel")} variant="outline" height={ui.big ? 56 : 44} disabled={busy} onPress={() => void act(() => betAction(bet.id, { action: "cancel" }))} />
      ) : null}
    </View>
  );
}

/**
 * Who pays. The app never tells anyone to drink: sips always come with a forfeit, whoever drives tonight
 * gets the forfeit alone, and someone far gone gets water or a forfeit. The day after, only forfeits are left.
 */
function Losers({ bet, partyId, over }: { bet: Bet; partyId: string; over: boolean }) {
  const i18n = useT();
  const g = useGameT();
  const members = useCrewData((state) => state.live[partyId]?.members ?? NOBODY);
  const crewId = useCrewData((state) => state.live[partyId]?.party.crewId);
  const nameOf = useCrewNames(crewId);
  const losers = bet.picks.filter((p) => p.side !== bet.outcome);
  if (!losers.length) return <Text variant="h3">{i18n.t("night.bets.nobodyLost")}</Text>;
  return (
    <View style={styles.losers}>
      {losers.map((loser, i) => {
        const member = members.find((m) => m.userId === loser.userId);
        const offer = penaltyOffer({ noAlcohol: over || !!member?.designatedDriver, wasted: (member?.bac ?? 0) >= UI_LEVEL_ENTRY[3] }, bet.stake);
        return (
          <Animated.View key={loser.userId} entering={FadeIn.delay(i * 80).duration(duration.enter)} style={styles.loser}>
            <Avatar personId={loser.userId} name={nameOf(loser.userId, loser.name)} size={32} />
            <Text variant="h3" style={styles.flex}>
              {nameOf(loser.userId, loser.name)}
            </Text>
            <Text variant="small">{offer.kind === "sips_or_forfeit" ? g.plural("penalty.sipsOrForfeit", offer.sips) : g.t(offer.kind === "water_or_forfeit" ? "penalty.waterOrForfeit" : "penalty.forfeit")}</Text>
          </Animated.View>
        );
      })}
    </View>
  );
}

function NewBet({ visible, ui, onClose, submit }: { visible: boolean; ui: GameUi; onClose: () => void; submit: (bet: { id: string; question: string; stake: number; closesInMinutes: BetWindow }) => Promise<boolean> }) {
  const i18n = useT();
  const g = useGameT();
  const [question, setQuestion] = useState("");
  const [stake, setStake] = useState(2);
  const [window, setWindow] = useState<BetWindow>(null);
  const [sending, setSending] = useState(false);
  // One id for what is written: sent twice, it stays one bet.
  const id = useRef(newId());
  const ideas = useMemo(() => (["i1", "i2", "i3", "i4", "i5", "i6"] as const).map((key) => i18n.t(`night.bets.ideas.${key}`)), [i18n]);
  const send = async () => {
    if (!question.trim() || sending) return;
    setSending(true);
    if (await submit({ id: id.current, question: question.trim(), stake, closesInMinutes: window })) {
      id.current = newId();
      setQuestion("");
    }
    setSending(false);
  };
  return (
    <Sheet visible={visible} title={i18n.t("night.bets.new")} onClose={onClose}>
      <Field label={i18n.t("night.bets.question")} placeholder={i18n.t("night.bets.placeholder")} value={question} onChangeText={setQuestion} maxLength={100} returnKeyType="done" />
      <View style={styles.chips}>
        {ideas.map((idea) => (
          <Chip key={idea} label={idea} selected={idea === question} onPress={() => setQuestion(idea)} />
        ))}
      </View>
      <Text variant="label">{i18n.t("night.bets.stake")}</Text>
      <Stepper value={stake} min={1} max={5} onChange={setStake} unit={g.plural("penalty.sipsOrForfeit", stake).replace(/^\S+\s+/, "")} size={36} editable={false} decreaseLabel={i18n.t("night.bets.lower")} increaseLabel={i18n.t("night.bets.higher")} />
      <Text variant="label">{i18n.t("night.bets.closes")}</Text>
      <View style={styles.chips}>
        {WINDOWS.map((minutes) => (
          <Chip key={String(minutes)} label={minutes === null ? i18n.t("night.bets.allNight") : minutes < 60 ? formatDuration(minutes * 60_000, i18n.language) : formatHours(minutes / 60, i18n.language)} selected={minutes === window} onPress={() => setWindow(minutes)} />
        ))}
      </View>
      <Button label={i18n.t("night.bets.submit")} height={ui.action} disabled={!question.trim()} loading={sending} onPress={() => void send()} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  card: { borderRadius: radius.sheet, padding: 16, gap: 14 },
  sides: { flexDirection: "row", gap: 8 },
  side: { borderRadius: radius.button, borderBottomWidth: 5, padding: 12, justifyContent: "space-between", gap: 8 },
  sideHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  lost: { opacity: 0.45 },
  other: { opacity: 0.75 },
  faces: { flexDirection: "row", alignItems: "center", minHeight: 28 },
  overlap: { marginLeft: -9 },
  foot: { flexDirection: "row", alignItems: "center", gap: 10 },
  calls: { flexDirection: "row", gap: 10 },
  losers: { gap: 8 },
  loser: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 36 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
