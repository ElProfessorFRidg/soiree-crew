import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { LinearTransition } from "react-native-reanimated";
import { duration } from "@crew/design-tokens";
import { createTruthDare, mathRandom, truthDareReducer, type TruthDareCard } from "@crew/games";
import { easings } from "@/motion/easing";
import { haptic } from "@/motion/haptics";
import { useTheme } from "@/theme";
import { Button } from "@/ui/Button";
import { Numeral, Text } from "@/ui/Text";
import { useEngine, useGameUi, useWastedIds } from "../hooks";
import { lastSeen, useSeenCard } from "../seenCards";
import { useGameT } from "../i18n";
import { toEnginePlayer } from "../store";
import { EndScreen, topOf } from "../ui/EndScreen";
import { GameShell } from "../ui/GameShell";
import { FlipCard } from "../ui/motion";
import { PenaltyList } from "../ui/PenaltyList";
import { RoundTimer } from "../ui/RoundTimer";
import { SwipeCard } from "../ui/SwipeCard";
import { cardText } from "../cardText";
import { CardTag, CardText, GameCard, cardColours, ids, useTable, type GameScreenProps } from "./common";

export function TruthDareScreen({ session, content, onAgain }: GameScreenProps) {
  const g = useGameT();
  const ui = useGameUi();
  const theme = useTheme();
  const table = useTable(session);
  const [state, dispatch] = useEngine(
    () => createTruthDare({ players: session.players.map(toEnginePlayer), level: session.level, content: content.truthDare, rng: mathRandom, seen: lastSeen }),
    truthDareReducer,
  );
  useSeenCard(state.current?.item.value, session.startedAt);
  const wasted = useWastedIds(table.all);
  // The card keeps its last face while it turns back, and nobody can pick again until it is down.
  const shown = useRef<TruthDareCard | null>(null);
  if (state.current) shown.current = state.current;
  const [turning, setTurning] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishing = useRef(false);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    finishing.current = false;
  }, []);

  const shellProps = {
    gameId: session.gameId,
    players: table.all,
    activeIds: ids(state.order.players),
    ledger: state.ledger,
    step: state.phase,
    onRemovePlayer: (id: string) => dispatch({ type: "removePlayer", playerId: id }),
    onAddPlayer: (p: Parameters<typeof table.add>[0]) => dispatch({ type: "addPlayer", player: table.add(p) }),
    onStop: () => dispatch({ type: "stop" }),
  };

  if (state.phase === "end") {
    return (
      <GameShell {...shellProps} over onAddPlayer={state.endReason === "notEnoughPlayers" ? shellProps.onAddPlayer : undefined}>
        <EndScreen session={session} activeIds={shellProps.activeIds} players={table.all} ledger={state.ledger} endReason={state.endReason} record={topOf(state.refusals, "records.truthDare")} onAgain={onAgain} />
      </GameShell>
    );
  }

  const finish = (action: { type: "done" } | { type: "refuse" }) => {
    if (finishing.current || state.phase !== "card") return;
    finishing.current = true;
    dispatch(action);
    setTurning(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      finishing.current = false;
      setTurning(false);
    }, duration.flip);
  };
  const choose = (kind: "truth" | "dare") => {
    if (turning || state.phase === "card") return;
    haptic.select();
    dispatch({ type: "choose", kind });
  };

  const card = shown.current;
  const player = state.current ? state.current.playerId : state.order.players[state.order.turn]?.id;
  const footer =
    state.phase === "card" ? (
      <View style={styles.row}>
        <Button label={g.t("games.truthDare.refuse")} variant="secondary" height={ui.action} style={styles.flex} onPress={() => finish({ type: "refuse" })} />
        <Button label={g.t("games.truthDare.done")} height={ui.action} style={styles.flex} onPress={() => finish({ type: "done" })} />
      </View>
    ) : (
      <View style={styles.row}>
        <Button label={g.t("games.truthDare.truth")} variant="water" height={ui.action} style={styles.flex} disabled={turning} onPress={() => choose("truth")} />
        <Button label={g.t("games.truthDare.dare")} height={ui.action} style={styles.flex} disabled={turning} onPress={() => choose("dare")} />
      </View>
    );

  return (
    <GameShell {...shellProps} currentPlayerId={player} turn={g.t("shell.turn")} footer={footer}>
      <RoundTimer seconds={session.timerSeconds} roundKey={state.turns} paused={state.phase !== "card"} />
      {/* Before the card: under it, a small phone hid what the last refusal costs. */}
      <PenaltyList lines={state.lastPenalties} players={table.all} wasted={wasted} forfeits={content.forfeits} />
      {/* MOT-06: a drawn card goes right when done, left when refused; the buttons do the same. */}
      <Animated.View layout={ui.calmMotion ? undefined : LinearTransition.duration(duration.reorder).easing(easings.reorder)}>
      <SwipeCard
        cardKey={`${state.phase}-${state.turns}`}
        right={state.phase === "card" ? { label: g.t("games.truthDare.done"), onCommit: () => finish({ type: "done" }) } : undefined}
        left={state.phase === "card" ? { label: g.t("games.truthDare.refuse"), onCommit: () => finish({ type: "refuse" }) } : undefined}
      >
      <FlipCard
        flipped={state.phase === "card"}
        style={{ height: ui.big ? 320 : 380 }}
        front={
          <View style={[styles.front, { backgroundColor: theme.surfaceRaised }]}>
            <Numeral size={54}>{g.t("games.truthDare.truth")}</Numeral>
            <Text variant="small">{g.t("games.truthDare.or")}</Text>
            <Numeral size={54}>{g.t("games.truthDare.dare")}</Numeral>
          </View>
        }
        back={
          card ? (
            <GameCard style={[styles.back, { backgroundColor: card.kind === "truth" ? cardColours.water : cardColours.amber }]}>
              <CardTag label={card.kind === "truth" ? g.t("games.truthDare.truth") : g.t("games.truthDare.dare")} colour={theme.text} />
              <CardText>{cardText(card.item.value, { player: table.nameOf(card.playerId), other: table.nameOf(card.otherId) })}</CardText>
              <Text variant="small" color={cardColours.muted}>
                {table.nameOf(card.playerId)}
              </Text>
            </GameCard>
          ) : (
            <View />
          )
        }
      />
      </SwipeCard>
      </Animated.View>
    </GameShell>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 10 },
  flex: { flex: 1 },
  front: { flex: 1, borderRadius: 24, alignItems: "center", justifyContent: "center", gap: 6 },
  back: { flex: 1 },
});
