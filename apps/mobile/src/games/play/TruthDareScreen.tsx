import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn, useSharedValue } from "react-native-reanimated";
import { createTruthDare, mathRandom, truthDareReducer, type PenaltyLine, type TruthDareAction, type TruthDareCard, type TruthDareKind, type TruthDareState } from "@crew/games";
import { haptic } from "@/motion/haptics";
import { ThemeProvider } from "@/theme";
import { cardText } from "../cardText";
import { useEngine, useGameUi, useWastedIds } from "../hooks";
import { useGameT } from "../i18n";
import { run } from "../scene/clock";
import { personTones } from "../scene/colours";
import { DockLine, DockLink, DockRow, SinkButton, ThenLine } from "../scene/Dock";
import { DOCK_WIDTH } from "../scene/frame";
import { DOOR_FRAME_ON_SHELF, Paper } from "../scene/doors/DoorArt";
import { Doorway, type Sheet } from "../scene/doors/Doorway";
import { doorsLayout } from "../scene/doors/layout";
import { comesOut, doorAfter, firstStep, FREE, LENGTH, OPEN, REFUSE, SHUT, type DoorStep, type Move } from "../scene/doors/steps";
import { MainRow } from "../scene/MainRow";
import { Part } from "../scene/Part";
import { LastScene } from "../scene/SceneEnd";
import { SceneTimer } from "../scene/SceneTimer";
import { SlipSpot } from "../scene/SlipSpot";
import { Stage } from "../scene/Stage";
import { Swipeable } from "../scene/Swipeable";
import { useLagged } from "../scene/useLagged";
import { SAME_TAP, useScene } from "../scene/useScene";
import { useTimers } from "../scene/useTimers";
import { lastSeen, useSeenCard } from "../seenCards";
import { toEnginePlayer, type TablePlayer } from "../store";
import { topOf, type GameEndInput } from "../ui/gameEnd";
import { GameShell, type ShellActions } from "../ui/GameShell";
import { usePayers } from "../ui/penalties";
import { ids, useTable, type GameScreenProps } from "./common";

export function TruthDareScreen({ session, content, onAgain }: GameScreenProps) {
  const ui = useGameUi();
  const table = useTable(session);
  const [state, dispatch] = useEngine(
    () => createTruthDare({ players: session.players.map(toEnginePlayer), level: session.level, content: content.truthDare, rng: mathRandom, seen: lastSeen }),
    truthDareReducer,
  );
  useSeenCard(state.current?.item.value, session.startedAt);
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
          <DoorsScene
            shell={shell}
            state={state}
            dispatch={dispatch}
            players={table.all}
            nameOf={table.nameOf}
            wasted={wasted}
            forfeits={content.forfeits}
            seconds={session.timerSeconds}
            hold={hold}
            endInput={{ session, players: table.all, activeIds, ledger: state.ledger, endReason: state.endReason, record: topOf(state.refusals, "records.truthDare") }}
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
  state: TruthDareState;
  dispatch: (action: TruthDareAction) => void;
  players: readonly TablePlayer[];
  nameOf: (id: string | null | undefined) => string;
  wasted: ReadonlySet<string>;
  forfeits: GameScreenProps["content"]["forfeits"];
  seconds: number;
  hold: React.RefObject<(held: boolean) => void>;
  endInput: GameEndInput;
  onAgain: GameScreenProps["onAgain"];
  drunk: boolean;
}

const NO_LINES: readonly PenaltyLine[] = [];
/** ms before the buttons say what comes next. */
const LAG: Record<Move, number> = { rests: 0, opens: OPEN.dock, refuses: REFUSE.dock, shuts: SHUT.dock, frees: FREE.dock };

/** Whose name is over the doors. */
const turnOf = ({ current, order }: TruthDareState): string => current?.playerId ?? order.players[order.turn]?.id ?? "";

function DoorsScene({ shell, state, dispatch, players, nameOf, wasted, forfeits, seconds, hold, endInput, onAgain, drunk }: SceneProps) {
  const g = useGameT();
  const scene = useScene(drunk);
  const { frame, calm, still, lock, act } = scene;
  const { after, cancel } = useTimers<"hit" | "nail1" | "nail2" | "nail3" | "paper">();
  const [covered, setCovered] = useState(false);
  hold.current = (held) => {
    setCovered(held);
    if (!held) lock.lock(400);
  };
  const layout = useMemo(() => doorsLayout(frame), [frame]);

  const [step, setStep] = useState<DoorStep>(() => firstStep(state));
  if (step.state !== state) setStep(doorAfter(step, state));
  const { move, n, side } = step;
  // Two clocks in turn: the one that is about to play has been at 0 for a while.
  const clocks = [useSharedValue(0), useSharedValue(0)] as const;
  const clock = clocks[(n % 2) as 0 | 1];
  // A card thrown by the finger is gone already: it does not leave a second time.
  const thrown = useRef(false);
  useLayoutEffect(() => {
    if (n === 0) return;
    clocks[((n + 1) % 2) as 0 | 1].value = 0;
    if (calm) clock.value = LENGTH[move];
    else run(clock, LENGTH[move]);
    if (move === "opens") {
      thrown.current = false;
      after("hit", calm ? 0 : OPEN.hit, haptic.heavy);
    } else if (move === "refuses") {
      after("hit", calm ? 0 : REFUSE.slam, haptic.heavy);
      if (!calm) (["nail1", "nail2", "nail3"] as const).forEach((name, i) => after(name, REFUSE.nails[i]!, haptic.heavy));
      after("paper", calm ? 0 : REFUSE.slip + 100, haptic.error);
    } else {
      cancel("nail1", "nail2", "nail3", "paper");
      if (move === "shuts") after("hit", calm ? 0 : SHUT.slam, haptic.confirmed);
    }
  }, [n]);
  const told = useLagged(step, calm ? 0 : LAG[move]);
  const payers = usePayers(state.phase === "refused" ? state.lastPenalties : NO_LINES, players, wasted, forfeits);

  const words = useMemo(() => ({ truth: g.t("games.truthDare.truth"), dare: g.t("games.truthDare.dare") }), [g]);
  const sheetOf = (card: TruthDareCard | null | undefined): Sheet | null => (card ? { kind: card.kind, text: cardText(card.item.value, { player: nameOf(card.playerId), other: nameOf(card.otherId) }) } : null);
  const { paper, door } = layout;
  const out = useMemo(() => comesOut(door.x[side] + door.width / 2 - (paper.x + paper.width / 2), door.y + door.height / 2 - (paper.y + paper.height / 2)), [layout, side]);

  if (state.phase === "end") return <LastScene scene={scene} shell={shell} gameId="truthDare" input={endInput} object={DOOR_FRAME_ON_SHELF} record={{ tally: state.refusals, key: "records.truthDare" }} onAgain={onAgain} />;

  const personOf = (id: string) => ({ id, name: nameOf(id) });
  const person = personOf(turnOf(state));
  const old = step.before && (move === "shuts" || move === "frees") ? turnOf(step.before) : person.id;
  const sheet = state.phase === "card" ? sheetOf(state.current) : null;
  const leaving = (move === "refuses" || move === "shuts") && !thrown.current ? sheetOf(step.before?.current) : null;

  const choose = (kind: TruthDareKind) => act(() => dispatch({ type: "choose", kind }), calm ? SAME_TAP : OPEN.lock);
  const done = act(() => dispatch({ type: "done" }));
  const refuse = act(() => dispatch({ type: "refuse" }), calm ? SAME_TAP : REFUSE.lock);
  const pass = act(() => dispatch({ type: "pass" }));

  // --- the dock says what the drawing has reached
  const t = told.state.phase === "end" ? state : told.state;
  const waiting = told !== step;
  const { players: seats, turn } = t.order;
  const turnNow = Math.max(0, seats.findIndex((p) => p.id === turnOf(t)));
  const next = seats[(turnNow + 1) % seats.length] ?? seats[turn]!;
  const dockKey = `${t.phase}-${t.turns}`;
  const room = (Math.min(frame.width, DOCK_WIDTH) - 32 - 12) / 2 - 26;
  const button = (kind: TruthDareKind) => <SinkButton kind={kind === "truth" ? "water" : "coral"} label={words[kind]} height={frame.button} room={room} big={drunk} held={lock.locked || waiting} waiting={waiting} step={dockKey} onPress={choose(kind)} />;
  const spoken = sheet ? `${person.name}. ${words[sheet.kind]}. ${sheet.text}` : state.phase === "refused" ? `${person.name}. ${g.t("games.truthDare.refused")}` : `${person.name}. ${words.truth}, ${words.dare}.`;
  return (
    <Stage
      scene={scene}
      shell={shell}
      gameId="truthDare"
      status={null}
      tones={personTones(person.id)}
      dockColour={personTones(person.id).dock}
      dockKey={dockKey}
      spoken={spoken}
      dock={
        <>
          {t.phase === "choose" ? (
            <DockRow>
              {button("truth")}
              {button("dare")}
            </DockRow>
          ) : t.phase === "card" ? (
            <MainRow scene={scene} label={g.t("games.truthDare.done")} step={dockKey} waiting={waiting} onPress={done} second={{ label: g.t("games.truthDare.refuse"), onPress: refuse }} />
          ) : (
            <MainRow scene={scene} label={g.t("shell.to", { name: next.name })} step={dockKey} waiting={waiting} onPress={pass} payer={payers[0]} />
          )}
          {frame.wide ? null : (
            <DockLine>
              {t.phase === "refused" ? <DockLink label={g.t("shell.players")} onPress={shell.showPlayers} /> : <ThenLine template={g.t("shell.then")} personId={next.id} name={next.name} onPress={shell.showPlayers} hint={g.t("shell.showPlayers")} />}
            </DockLine>
          )}
        </>
      }
      front={<SceneTimer frame={frame} seconds={state.phase === "card" ? seconds : 0} roundKey={state.turns} paused={covered} />}
    >
      <View style={styles.fill} pointerEvents="box-none">
        <Doorway
          frame={frame}
          layout={layout}
          move={move}
          side={side}
          clock={clock}
          person={person}
          before={old !== person.id ? personOf(old) : null}
          words={words}
          refused={g.t("games.truthDare.refused")}
          leaving={leaving}
          idle={!still && state.phase === "choose" && told === step && !lock.locked}
          knocks={state.turns % 2 ? 0 : 1}
        />
      </View>
      {state.phase === "choose"
        ? (["truth", "dare"] as const).map((kind, i) => (
            <Pressable key={kind} accessibilityRole="button" accessibilityLabel={words[kind]} disabled={lock.locked} onPress={choose(kind)} style={[styles.at, { left: door.x[i as 0 | 1], top: door.y, width: door.width, height: door.height }]} />
          ))
        : null}
      {sheet ? (
        <View style={[styles.at, { left: paper.x, top: paper.y, width: paper.width, height: paper.height }]} pointerEvents="box-none">
          <Swipeable
            cardKey={state.turns}
            order={1}
            width={paper.width}
            height={paper.height}
            enabled={!drunk && !lock.locked}
            calm={calm}
            exiting={null}
            says={{ left: g.t("games.truthDare.refuse"), right: g.t("games.truthDare.done") }}
            onSwipe={(way) => {
              thrown.current = true;
              (way === "left" ? refuse : done)();
            }}
          >
            <Part clock={clock} keys={move === "opens" ? out : REST} style={{ left: paper.width / 2, top: paper.height / 2, width: 0, height: 0 }}>
              <Animated.View entering={calm ? FadeIn.duration(150) : undefined} style={[styles.at, { left: -paper.width / 2, top: -paper.height / 2 }]}>
                <Paper kind={sheet.kind} word={words[sheet.kind]} text={sheet.text} box={paper} />
              </Animated.View>
            </Part>
          </Swipeable>
        </View>
      ) : null}
      {state.phase === "refused" && payers.length > 0 ? <SlipSpot key={state.turns} scene={scene} payers={payers} seats={seats.length} at={REFUSE.slip} left={layout.slip.left} width={layout.slip.width} bottom={layout.slip.bottom} maxHeight={layout.slip.maxHeight} alone /> : null}
    </Stage>
  );
}

const REST = [{ at: 0 }] as const;

const styles = StyleSheet.create({
  fill: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 },
  at: { position: "absolute" },
});
