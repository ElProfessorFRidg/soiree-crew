import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn, useSharedValue } from "react-native-reanimated";
import { createNeverEver, mathRandom, neverEverReducer, type NeverEverAction, type NeverEverState, type PenaltyLine } from "@crew/games";
import { haptic } from "@/motion/haptics";
import { ThemeProvider } from "@/theme";
import { useEngine, useGameUi, useWastedIds } from "../hooks";
import { useGameT } from "../i18n";
import { play, useIdle } from "../scene/clock";
import { personTones } from "../scene/colours";
import { DockLine, DockLink, ThenLine } from "../scene/Dock";
import { MainRow } from "../scene/MainRow";
import { Doors, NUDGE_MS } from "../scene/never/Doors";
import { trapLayout } from "../scene/never/layout";
import { BACK, DROP, SHAKE } from "../scene/never/steps";
import { BinFront, DOOR_ON_SHELF, Machine, Poster } from "../scene/never/TrapdoorArt";
import { Part } from "../scene/Part";
import { LastScene } from "../scene/SceneEnd";
import { SceneTimer } from "../scene/SceneTimer";
import { SlipSpot } from "../scene/SlipSpot";
import { Stage } from "../scene/Stage";
import { Swipeable } from "../scene/Swipeable";
import { useEvent } from "../scene/useEvent";
import { useLagged } from "../scene/useLagged";
import { useScene } from "../scene/useScene";
import { useTimers } from "../scene/useTimers";
import { lastSeen, useSeenCard } from "../seenCards";
import { toEnginePlayer, type TablePlayer } from "../store";
import { topOf, type GameEndInput } from "../ui/gameEnd";
import { GameShell, type ShellActions } from "../ui/GameShell";
import { usePayers } from "../ui/penalties";
import { ids, useTable, type GameScreenProps } from "./common";

export function NeverEverScreen({ session, content, onAgain }: GameScreenProps) {
  const ui = useGameUi();
  const table = useTable(session);
  const [state, dispatch] = useEngine(
    () => createNeverEver({ players: session.players.map(toEnginePlayer), level: session.level, content: content.neverEver, rng: mathRandom, seen: lastSeen }),
    (s: NeverEverState, a: NeverEverAction) => neverEverReducer(s, a),
  );
  useSeenCard(state.card?.value, session.startedAt);
  const wasted = useWastedIds(table.all);
  const over = state.phase === "end";
  const activeIds = ids(state.order.players);
  const hold = useRef<(held: boolean) => void>(() => undefined);
  return (
    <GameShell
      gameId={session.gameId}
      players={table.all}
      activeIds={activeIds}
      ledger={state.ledger}
      over={over}
      onRemovePlayer={(id) => dispatch({ type: "removePlayer", playerId: id })}
      onAddPlayer={!over || state.endReason === "notEnoughPlayers" ? (p) => dispatch({ type: "addPlayer", player: table.add(p) }) : undefined}
      onStop={() => dispatch({ type: "stop" })}
      onHold={(held) => hold.current(held)}
      scene={(shell) => (
        <ThemeProvider force="dark">
          <NeverScene
            shell={shell}
            state={state}
            dispatch={dispatch}
            players={table.all}
            wasted={wasted}
            forfeits={content.forfeits}
            seconds={session.timerSeconds}
            hold={hold}
            endInput={{ session, players: table.all, activeIds, ledger: state.ledger, endReason: state.endReason, record: topOf(state.confessions, "records.neverEver") }}
            onAgain={onAgain}
            drunk={ui.big}
          />
        </ThemeProvider>
      )}
    />
  );
}

interface SceneProps {
  shell: ShellActions;
  state: NeverEverState;
  dispatch: (action: NeverEverAction) => void;
  players: readonly TablePlayer[];
  wasted: ReadonlySet<string>;
  forfeits: GameScreenProps["content"]["forfeits"];
  seconds: number;
  hold: React.RefObject<(held: boolean) => void>;
  endInput: GameEndInput;
  onAgain: GameScreenProps["onAgain"];
  drunk: boolean;
}

const NO_LINES: readonly PenaltyLine[] = [];
const NOBODY: readonly string[] = [];
const REST = [{ at: 0 }] as const;

function NeverScene({ shell, state, dispatch, players, wasted, forfeits, seconds, hold, endInput, onAgain, drunk }: SceneProps) {
  const g = useGameT();
  const scene = useScene(drunk);
  const { frame, calm, still, lock, act } = scene;
  const { after } = useTimers<"land" | "paper">();
  const [covered, setCovered] = useState(false);
  hold.current = (held) => {
    setCovered(held);
    if (!held) lock.lock(400);
  };
  const { order, guilty, card, deck } = state;
  const fallen = state.phase === "fallen";
  const seats = order.players;

  // The longest sentence of the game decides once for all how high the card is: nothing moves from one card to the next.
  const [longest] = useState(() => [state.card, ...state.deck].reduce((most, c) => (c && c.value.length > most.length ? c.value : most), ""));
  const names = seats.map((p) => p.name).join("\n");
  const layout = useMemo(() => trapLayout(frame, names.split("\n"), longest, drunk), [frame, names, longest, drunk]);

  // --- the fall, and those who come back up with the next card
  const drop = useSharedValue(0);
  const up = useSharedValue(BACK);
  const [back, setBack] = useState<{ of: string; who: readonly string[] }>({ of: "", who: NOBODY });
  const down = fallen ? guilty.join() : "";
  if (fallen && back.of !== down) setBack({ of: down, who: guilty });
  const cardId = card?.id ?? "";
  useLayoutEffect(() => {
    if (fallen) {
      play(drop, DROP.length, calm);
      haptic.heavy();
      if (!calm) after("land", DROP.land, haptic.heavy);
      after("paper", calm ? 0 : DROP.slip + 100, haptic.error);
      return;
    }
    drop.value = 0;
    if (back.who.length > 0) play(up, BACK, calm);
  }, [fallen, cardId]);
  const nudge = useSharedValue(NUDGE_MS);
  useIdle(nudge, !still && !fallen && guilty.length === 0, { length: NUDGE_MS, first: 3_000, every: 4_600, times: 3 });

  const payers = usePayers(fallen ? state.lastPenalties : NO_LINES, players, wasted, forfeits);
  const told = useLagged(state, fallen && !calm ? DROP.dock : 0);

  const toggle = useEvent((playerId: string) => {
    if (lock.isLocked() || state.phase !== "card") return;
    (guilty.includes(playerId) ? haptic.select : haptic.confirmed)();
    dispatch({ type: "toggle", playerId });
  });
  const goOn = () => dispatch({ type: state.phase === "card" && guilty.length > 0 ? "open" : "next" });
  if (state.phase === "end" || !card) return <LastScene scene={scene} shell={shell} gameId="neverEver" input={endInput} object={DOOR_ON_SHELF} record={{ tally: state.confessions, key: "records.neverEver" }} onAgain={onAgain} />;

  const seat = (ahead: number) => seats[(order.turn + ahead) % seats.length]!;
  const reader = seat(0);
  const tones = personTones(reader.id);
  const { poster, slip } = layout;
  const prompt = g.t("games.neverEver.prompt");
  const loose = !fallen && guilty.length > 0;
  const under = deck[0];

  const t = told.phase === "end" ? state : told;
  const last = t.deck.length === 0;
  const paying = t.phase === "fallen";
  const wayOn = !paying && t.guilty.length > 0 ? g.t("games.neverEver.open") : last ? g.t("end.title") : paying ? g.t("shell.to", { name: seat(1).name }) : g.t("games.neverEver.next");
  return (
    <Stage
      scene={scene}
      shell={shell}
      gameId="neverEver"
      status={g.plural("games.neverEver.cardsLeft", deck.length)}
      tones={tones}
      dockColour={tones.dock}
      dockKey={`${cardId}-${paying}`}
      spoken={`${reader.name}. ${prompt} ${card.value}`}
      dock={
        <>
          <MainRow scene={scene} label={wayOn} step={`${cardId}-${paying ? "paid" : t.guilty.length > 0 ? "open" : "next"}`} waiting={t !== state} onPress={act(goOn, loose && !calm ? DROP.lock : undefined)} />
          {frame.wide ? null : <DockLine>{paying || last ? <DockLink label={g.t("shell.players")} onPress={shell.showPlayers} /> : <ThenLine template={g.t("shell.then")} personId={seat(1).id} name={seat(1).name} onPress={shell.showPlayers} hint={g.t("shell.showPlayers")} />}</DockLine>}
        </>
      }
      front={<SceneTimer frame={frame} seconds={fallen ? 0 : seconds} roundKey={cardId} paused={covered} />}
    >
      <View style={styles.fill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        <Part clock={drop} keys={fallen ? SHAKE : REST} style={styles.fill}>
          <Machine layout={layout} width={frame.width} base={frame.base} />
          <Doors layout={layout} players={seats} guilty={guilty} fallen={fallen} back={fallen ? NOBODY : back.who} drop={drop} up={up} nudge={nudge} nervous={(order.turn * 2 + 1) % seats.length} calm={calm} />
          <View style={[styles.layer, styles.front, { left: layout.machine.x - 4, top: layout.lip }]}>
            <BinFront width={layout.machine.width + 8} height={frame.base - layout.lip} text={g.t("games.neverEver.guilty")} />
          </View>
        </Part>
      </View>
      {fallen
        ? null
        : seats.map((person, i) => {
            const cell = layout.cells[i];
            const on = guilty.includes(person.id);
            return cell ? (
              <Pressable
                key={person.id}
                accessibilityRole="checkbox"
                accessibilityLabel={person.name}
                accessibilityState={{ checked: on }}
                onPress={() => toggle(person.id)}
                style={[styles.layer, { left: cell.x - 4, top: cell.y - 3, width: cell.width + 8, height: cell.height + 6 }]}
              />
            ) : null;
          })}
      <View style={[styles.layer, { left: poster.x, top: poster.y, width: poster.width, height: poster.height }]} pointerEvents="box-none">
        {under && !fallen ? (
          <View style={styles.layer} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
            <Poster id={seat(1).id} name={seat(1).name} prompt={prompt} text={under.value} box={poster} />
          </View>
        ) : null}
        <Swipeable cardKey={cardId} order={deck.length} width={poster.width} height={poster.height} enabled={!drunk && !lock.locked} calm={calm} stays={fallen ? last : loose || last} onSwipe={act(goOn, loose && !calm ? DROP.lock : undefined)}>
          <Animated.View entering={calm ? FadeIn.duration(150) : undefined}>
            <Poster id={reader.id} name={reader.name} prompt={prompt} text={card.value} box={poster} />
          </Animated.View>
        </Swipeable>
      </View>
      {fallen && payers.length > 0 ? <SlipSpot key={cardId} scene={scene} payers={payers} seats={seats.length} at={DROP.slip} left={slip.left} width={slip.width} bottom={slip.bottom} maxHeight={slip.maxHeight} /> : null}
    </Stage>
  );
}

const styles = StyleSheet.create({
  fill: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 },
  layer: { position: "absolute" },
  /** Over whoever falls into the bin. */
  front: { zIndex: 3 },
});
