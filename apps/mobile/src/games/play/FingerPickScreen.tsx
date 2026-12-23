import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, Text, View, type GestureResponderEvent } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { space } from "@crew/design-tokens";
import { createFingerPick, FINGER_SETTLE_MS, FINGER_SIPS, fingerPickReducer, type FingerPickState, type PenaltyLine } from "@crew/games";
import { haptic } from "@/motion/haptics";
import { ThemeProvider } from "@/theme";
import { useEngine, useGameUi, useTicker, useWastedIds } from "../hooks";
import { useGameT } from "../i18n";
import { bigWords } from "../scene/bigWords";
import { DANGER, paint, TABLE, type GroundTones } from "../scene/colours";
import { DockLine, DockLink, DockNote, DockRow, DockSay, NamePicker } from "../scene/Dock";
import { endPlace, tiles, tooManyFor } from "../scene/finger/layout";
import { dudAt, HEATS, HIT, SNAP } from "../scene/finger/steps";
import { Tiles, TRAP_ON_SHELF } from "../scene/finger/TrapArt";
import { Hero, Traps } from "../scene/finger/Traps";
import type { Key } from "../scene/keys";
import { LEAVE } from "../scene/leave";
import { MainRow } from "../scene/MainRow";
import { FONT } from "../scene/metrics";
import { Part } from "../scene/Part";
import { LastScene } from "../scene/SceneEnd";
import { SlipSpot } from "../scene/SlipSpot";
import { Stage } from "../scene/Stage";
import { useClock } from "../scene/useClock";
import { useLagged } from "../scene/useLagged";
import { useScene, type Scene } from "../scene/useScene";
import { useTimers } from "../scene/useTimers";
import { Words } from "../scene/Words";
import type { TablePlayer } from "../store";
import { GameShell, type ShellActions } from "../ui/GameShell";
import type { GameEndInput } from "../ui/gameEnd";
import { usePayers } from "../ui/penalties";
import { Sheet } from "../ui/Sheet";
import { ids, useTable, type GameScreenProps } from "./common";

export function FingerPickScreen({ session, content, onAgain }: GameScreenProps) {
  const ui = useGameUi();
  const table = useTable(session);
  const [state, dispatch] = useEngine(() => createFingerPick(session.level), fingerPickReducer);
  const wasted = useWastedIds(table.all);
  // It has no last round: leaving is what ends it, once there is something to show.
  const [ended, setEnded] = useState(false);
  const counted = Object.values(state.ledger).some((sips) => sips > 0);
  return (
    <GameShell
      gameId={session.gameId}
      players={table.all}
      activeIds={ids(table.all)}
      ledger={state.ledger}
      onStop={() => undefined}
      over
      onBack={counted && !ended ? () => setEnded(true) : undefined}
      scene={(shell) => (
        <ThemeProvider force="dark">
          <FingerScene shell={shell} state={state} dispatch={dispatch} players={table.all} wasted={wasted} forfeits={content.forfeits} drunk={ui.big} endInput={ended ? { session, players: table.all, activeIds: ids(table.all), ledger: state.ledger, endReason: "stopped", record: null } : null} onAgain={onAgain} />
        </ThemeProvider>
      )}
    />
  );
}

interface SceneProps {
  shell: ShellActions;
  state: FingerPickState;
  dispatch: (action: Parameters<typeof fingerPickReducer>[1]) => void;
  players: readonly TablePlayer[];
  wasted: ReadonlySet<string>;
  forfeits: GameScreenProps["content"]["forfeits"];
  drunk: boolean;
  endInput: GameEndInput | null;
  onAgain: GameScreenProps["onAgain"];
}

/** The floor warms up while nobody moves. */
const FLOORS: readonly Pick<GroundTones, "wall" | "dock">[] = [TABLE, { wall: "#5E6B22", dock: "#1F2409" }, { wall: "#96660F", dock: "#2A1A03" }];
const NOBODY = "nobody";
const IPHONE = Platform.OS === "ios" && !Platform.isPad;

function FingerScene({ shell, state, dispatch, players, wasted, forfeits, drunk, endInput, onAgain }: SceneProps) {
  const g = useGameT();
  const scene = useScene(drunk);
  const { frame, calm, lock, act } = scene;
  const { after, cancel } = useTimers<"warm" | "hot" | "hit" | "paper" | `dud${number}`>();
  const { phase, fingers, changedAt } = state;
  const chosen = phase === "chosen" ? fingers.find((f) => f.id === state.chosenId) : undefined;

  // --- the fingers. Every touch has its own number: the one that is chosen is a touch, never a name.
  const known = useRef(new Set<string>());
  /** Down somewhere else than on the board. */
  const outside = useRef(new Set<string>());
  /** How many were down just before the last event. */
  const were = useRef(0);
  const [dropped, setDropped] = useState(false);
  const sync = (event: GestureResponderEvent) => {
    const now = Date.now();
    were.current = known.current.size;
    const present = new Set<string>();
    const down = new Set<string>();
    for (const touch of event.nativeEvent.touches ?? []) {
      const id = String(touch.identifier);
      down.add(id);
      // Every finger on the glass is in the list, one that rests on the header or on the buttons too: it does not play.
      const inside = touch.pageY >= frame.head - 2 && touch.pageY <= frame.head + frame.room + 2;
      if (!known.current.has(id) && !inside) outside.current.add(id);
      if (outside.current.has(id)) continue;
      const at = { x: touch.locationX, y: touch.locationY + frame.head };
      present.add(id);
      if (known.current.has(id)) dispatch({ type: "move", id, ...at });
      else {
        known.current.add(id);
        haptic.select();
        setDropped(false);
        dispatch({ type: "down", id, ...at, at: now });
      }
    }
    for (const id of [...outside.current]) if (!down.has(id)) outside.current.delete(id);
    for (const id of [...known.current]) {
      if (present.has(id)) continue;
      known.current.delete(id);
      dispatch({ type: "up", id, at: now });
    }
  };
  /** The system took the touches back, right after it lifted them: on an iPhone that is what a sixth finger does. */
  const liftAll = () => {
    const now = Date.now();
    if (phase !== "chosen" && Math.max(were.current, known.current.size) > 1) setDropped(true);
    for (const id of known.current) dispatch({ type: "up", id, at: now });
    known.current.clear();
  };

  // --- the wait
  useTicker(phase === "settling", () => dispatch({ type: "tick", at: Date.now() }), 100);
  const [heat, setHeat] = useState(0);
  useEffect(() => {
    setHeat(0);
    if (phase !== "settling") return cancel("warm", "hot");
    const warm = (n: number) => () => {
      setHeat(n);
      haptic.select();
    };
    after("warm", HEATS[0] * FINGER_SETTLE_MS, warm(1));
    after("hot", HEATS[1] * FINGER_SETTLE_MS, warm(2));
  }, [phase, changedAt]);

  // --- the choice
  useLayoutEffect(() => {
    if (!chosen) return cancel("hit", "paper");
    lock.lock(SNAP.lock);
    const others = fingers.length - 1;
    if (!calm) for (let i = 0; i < others; i++) after(`dud${i}`, dudAt(i, others) + 60, haptic.select);
    after("hit", calm ? 0 : HIT, haptic.heavy);
    after("paper", calm ? 0 : SNAP.slip + 100, haptic.error);
  }, [chosen?.id]);
  const snapped = useLagged(chosen ?? null, chosen && !calm ? HIT : 0);
  const told = useLagged(snapped, snapped && !calm ? SNAP.dock - HIT : 0);

  // --- who pays: nobody has to say it, so the paper and its forfeit are there without a name
  const sips = FINGER_SIPS[state.level];
  const someone = useMemo((): TablePlayer[] => [{ ...players[0]!, id: NOBODY, name: "", noAlcohol: false }], [players]);
  const open = useMemo((): PenaltyLine[] => (snapped ? [{ playerId: NOBODY, sips }] : []), [snapped, sips]);
  const unnamed = usePayers(open, someone, wasted, forfeits);
  const named = usePayers(snapped ? state.lastPenalties : NO_LINES, players, wasted, forfeits);
  // A forfeit already drawn stays the one to do once the table has said whose finger it is.
  const payer = named.length > 0 && !unnamed[0]?.forfeit ? named[0] : unnamed[0];
  const owner = players.find((p) => p.id === state.lastPenalties[0]?.playerId) ?? null;
  const [naming, setNaming] = useState(false);
  const askWhose = act(() => setNaming(true));

  const floor = useMemo(() => tiles(frame), [frame]);
  const end = useMemo(() => (chosen ? endPlace(frame, chosen) : null), [frame, chosen?.x, chosen?.y]);
  const tones = snapped ? DANGER : FLOORS[phase === "settling" || chosen ? (chosen ? 2 : heat) : 0]!;
  const crowded = tooManyFor(players.length, IPHONE) && IPHONE;
  const say = dropped && fingers.length === 0 ? g.t("games.fingerPick.limit") : phase === "waiting" ? g.t("games.fingerPick.place") : g.t("games.fingerPick.hold");
  const whose = g.t("games.fingerPick.whose");
  if (endInput) return <LastScene scene={scene} shell={shell} gameId="fingerPick" input={endInput} object={TRAP_ON_SHELF} record={null} onAgain={onAgain} />;
  const sheet = Math.min(frame.width, 760) - 2 * space.screenX;
  return (
    <>
      <Stage
        scene={scene}
        shell={shell}
        gameId="fingerPick"
        status={null}
        helpHidden={phase === "settling"}
        tones={tones}
        from={snapped}
        dockColour={tones.dock}
        dockKey={told ? "again" : "play"}
        spoken={chosen ? `${g.t("games.fingerPick.chosen")} ${payer?.label ?? ""}` : null}
        dock={
          told ? (
            <>
              <View style={frame.wide ? styles.beside : null}>
                {/* Lying down there is one line only: the name is asked for beside the buttons. */}
                {frame.wide && !owner ? <DockLink label={whose} onPress={askWhose} disabled={lock.locked} /> : null}
                <View style={styles.main}>
                  <MainRow
                    scene={scene}
                    label={g.t("games.fingerPick.again")}
                    step={`again-${state.round}`}
                    payer={payer}
                    onPress={act(() => {
                      known.current.clear();
                      setNaming(false);
                      dispatch({ type: "reset" });
                    })}
                  />
                </View>
              </View>
              {frame.wide ? null : <DockLine>{owner ? <DockLink label={g.t("shell.players")} onPress={shell.showPlayers} /> : <DockLink label={whose} onPress={askWhose} disabled={lock.locked} />}</DockLine>}
            </>
          ) : (
            <>
              <DockRow>
                <DockSay height={frame.button}>{say}</DockSay>
              </DockRow>
              {frame.wide ? null : <DockLine>{fingers.length > 0 ? <DockNote>{g.plural("games.fingerPick.fingers", fingers.length)}</DockNote> : <DockLink label={g.t("shell.players")} onPress={shell.showPlayers} />}</DockLine>}
            </>
          )
        }
      >
        <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
          <Tiles width={frame.width} height={frame.height} d={floor} />
          {/* A trap runs off the edge rather than away from its finger. The header stays readable. */}
          <View style={[styles.table, { top: frame.head, height: frame.room }]}>
            <View style={[styles.origin, { top: -frame.head, width: frame.width, height: frame.height }]}>
              {fingers.length === 0 ? <Hero scene={scene} /> : null}
              <Traps key={state.round} scene={scene} fingers={fingers} changedAt={changedAt} settling={phase === "settling"} chosenId={chosen?.id ?? null} owner={owner} />
            </View>
          </View>
          <View style={[styles.lip, { top: frame.head - 4 }]} />
          {end ? <Verdict scene={scene} text={g.t("games.fingerPick.chosen")} {...end.words} /> : null}
        </View>
        {crowded && fingers.length === 0 && !dropped ? (
          <Text style={[styles.limit, { top: frame.head + 8 }]} maxFontSizeMultiplier={1.15}>
            {g.t("games.fingerPick.limit")}
          </Text>
        ) : null}
        <View
          style={[styles.surface, { top: frame.head, height: frame.room }]}
          accessible={!chosen}
          accessibilityLabel={g.t("games.fingerPick.surface")}
          accessibilityHint={say}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={sync}
          onResponderStart={sync}
          onResponderMove={sync}
          onResponderEnd={sync}
          onResponderRelease={sync}
          onResponderTerminate={liftAll}
        />
        {snapped && end && payer ? <SlipSpot key={`slip-${state.round}`} scene={scene} payers={[payer]} seats={players.length} at={SNAP.slip - HIT} {...end.slip} alone /> : null}
      </Stage>
      <Sheet visible={naming && phase === "chosen"} title={whose} onClose={() => setNaming(false)}>
        <View style={styles.names}>
          <NamePicker
            players={players}
            holderId=""
            grid={{ columns: frame.wide ? 4 : 2, cell: drunk ? 70 : 56, gap: 10, byName: false }}
            width={sheet + 32}
            held={false}
            label={(name) => name}
            onPick={(id) => {
              setNaming(false);
              lock.lock(700);
              haptic.confirmed();
              dispatch({ type: "assign", playerId: id });
            }}
          />
        </View>
      </Sheet>
    </>
  );
}

const NO_LINES: readonly PenaltyLine[] = [];
const WORD: readonly Key[] = [{ at: SNAP.word, s: 1.5, o: 0 }, { at: SNAP.word + 30, s: 1.4, o: 1, ease: "slam" }, { at: SNAP.word + 210, s: 1 }];

function Verdict({ scene, text, x, y, width, height }: { scene: Scene; text: string; x: number; y: number; width: number; height: number }) {
  const { calm } = scene;
  const clock = useClock(SNAP.length, calm);
  const words = useMemo(() => bigWords(text, width - 24, height * 1.06, height, 1), [text, width, height]);
  return (
    <Animated.View entering={calm ? FadeIn.duration(150) : undefined} exiting={calm ? undefined : LEAVE.up} style={[styles.words, { left: x, top: y, width, height }]}>
      <Part clock={clock} keys={WORD} style={{ width, height }}>
        <Words words={words} width={width} />
      </Part>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  table: { position: "absolute", left: 0, right: 0, overflow: "hidden" },
  origin: { position: "absolute", left: 0 },
  lip: { position: "absolute", left: 0, right: 0, height: 4, backgroundColor: paint.ink },
  beside: { flexDirection: "row", alignItems: "center", paddingLeft: 16 },
  main: { flexGrow: 1, flexShrink: 1 },
  names: { marginHorizontal: -16, paddingBottom: 6 },
  surface: { position: "absolute", left: 0, right: 0 },
  words: { position: "absolute", zIndex: 4 },
  limit: { position: "absolute", left: 20, right: 20, textAlign: "center", fontFamily: FONT.title, fontSize: 19, lineHeight: 24, color: paint.cream },
});
