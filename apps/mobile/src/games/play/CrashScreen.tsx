import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, View, type GestureResponderEvent } from "react-native";
import Animated, { cancelAnimation, Easing, FadeInDown, FadeInUp, ReduceMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { scaled } from "@crew/design-tokens";
import { CRASH_MAX_TILES, crashReducer, createCrash, multiplierAt, stakeAt, stillIn, type CrashState } from "@crew/games";
import { haptic } from "@/motion/haptics";
import { ThemeProvider } from "@/theme";
import { useEngine, useGameUi, useOnBackground, useTicker, useWastedIds } from "../hooks";
import { useGameT } from "../i18n";
import { DANGER, paint, personTones } from "../scene/colours";
import { Bang, Light } from "../scene/crash/Bang";
import { Beat, Crew, Flight, FLIGHT, Jump } from "../scene/crash/Flight";
import { ASK, crashLayout, hullAt, paperHeight, tileUnder, tileWidth, type CrashLayout } from "../scene/crash/layout";
import { ROCKET_ON_SHELF } from "../scene/crash/RocketArt";
import { BANG, BEAT, burst, CALM, capMs, crashAfter, crashTold, GIVEN, heatAt, LIFT, NIGHT, skyAt, type CrashStep } from "../scene/crash/steps";
import { DockLine, DockLink } from "../scene/Dock";
import { MainRow } from "../scene/MainRow";
import { fitSize, FONT, wrapText } from "../scene/metrics";
import { PersonBoard } from "../scene/PersonBoard";
import { LastScene } from "../scene/SceneEnd";
import { theSame } from "../scene/same";
import { SlipSpot } from "../scene/SlipSpot";
import { Stage } from "../scene/Stage";
import { useEvent } from "../scene/useEvent";
import { useLagged } from "../scene/useLagged";
import { useScene, type Scene } from "../scene/useScene";
import { useTimers } from "../scene/useTimers";
import { bigWords } from "../scene/bigWords";
import { toEnginePlayer, type TablePlayer } from "../store";
import { topOf, type GameEndInput } from "../ui/gameEnd";
import { GameShell, type ShellActions } from "../ui/GameShell";
import { usePayers } from "../ui/penalties";
import { ids, useTable, type GameScreenProps } from "./common";

type Dispatch = (action: Parameters<typeof crashReducer>[1]) => void;

export function CrashScreen({ session, content, onAgain }: GameScreenProps) {
  const ui = useGameUi();
  const table = useTable(session);
  const [state, dispatch] = useEngine(() => createCrash({ players: session.players.map(toEnginePlayer), level: session.level }), crashReducer);
  const wasted = useWastedIds(table.all);
  const over = state.phase === "end";
  const activeIds = ids(state.players);
  const hold = useRef<(held: boolean) => void>(() => undefined);
  const room = state.players.length < CRASH_MAX_TILES;
  return (
    <GameShell
      gameId={session.gameId}
      players={table.all}
      activeIds={activeIds}
      ledger={state.ledger}
      over={over}
      onRemovePlayer={(id) => dispatch({ type: "removePlayer", playerId: id })}
      onAddPlayer={room && (!over || state.endReason === "notEnoughPlayers") ? (p) => dispatch({ type: "addPlayer", player: table.add(p) }) : undefined}
      onStop={() => dispatch({ type: "stop" })}
      onHold={(held) => hold.current(held)}
      scene={(shell) => (
        <ThemeProvider force="dark">
          <CrashScene
            shell={shell}
            state={state}
            dispatch={dispatch}
            players={table.all}
            wasted={wasted}
            forfeits={content.forfeits}
            hold={hold}
            endInput={{ session, players: table.all, activeIds, ledger: state.ledger, endReason: state.endReason, record: topOf(state.bestExit, "records.crash") }}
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
  state: CrashState;
  dispatch: Dispatch;
  players: readonly TablePlayer[];
  wasted: ReadonlySet<string>;
  forfeits: GameScreenProps["content"]["forfeits"];
  hold: React.RefObject<(held: boolean) => void>;
  endInput: GameEndInput;
  onAgain: GameScreenProps["onAgain"];
  drunk: boolean;
}

function CrashScene({ shell, state, dispatch, players, wasted, forfeits, hold, endInput, onAgain, drunk }: SceneProps) {
  const g = useGameT();
  const scene = useScene(drunk);
  const { frame, calm, reduce, lock, act } = scene;
  const seats = state.players.length;
  const layout = useMemo(() => crashLayout(frame, Math.max(2, seats), drunk), [frame, seats, drunk]);
  const cap = capMs(state.level);
  const word = g.t("games.crash.atStake");

  // The engine is ahead: `shown` is what the drawing has reached, `told` what the dock says.
  const [step, setStep] = useState<CrashStep>(() => ({ state, lag: 0, dock: 0 }));
  if (step.state !== state) setStep(crashAfter(step, state, calm));
  const shown = useLagged(step, step.lag);
  const told = useLagged(shown, shown.dock);
  const now = shown.state;
  const boom = burst(now);
  const running = state.phase === "running";

  // --- 3, 2, 1, and the way back from a sheet
  const { after, cancel } = useTimers<"three" | "two" | "one" | "go" | "slip">();
  const [beat, setBeat] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const flight = useSharedValue(0);
  /** What has gone by and that the engine has not been told: it only hears of what changes something on the screen. */
  const owed = useRef(0);
  // Nobody left inside: how far it would have gone is worth a look, not a wait.
  const pace = running && stillIn(state).length === 0 ? 3 : 1;
  const fly = (from: number) => {
    flight.value = from;
    flight.value = withTiming(FLIGHT, { duration: scaled((FLIGHT - from) / pace), easing: Easing.linear, reduceMotion: ReduceMotion.Never });
  };
  const ground = () => {
    cancel("three", "two", "one", "go");
    cancelAnimation(flight);
    flight.value = 0;
    owed.current = 0;
    setBeat(null);
    setPaused(false);
  };
  const say = (n: number) => {
    setBeat(n);
    haptic.holdTick();
  };
  const launch = act(() => {
    if (state.phase !== "idle" || beat !== null) return;
    say(3);
    after("two", BEAT, () => say(2));
    after("one", 2 * BEAT, () => say(1));
    after("three", 3 * BEAT - LIFT, () => fly(0));
    after("go", 3 * BEAT, () => {
      setBeat(null);
      owed.current = 0;
      dispatch({ type: "start" });
    });
  });
  const resume = () => {
    say(2);
    after("one", BEAT, () => say(1));
    after("go", 2 * BEAT, () => {
      setBeat(null);
      setPaused(false);
      fly(LIFT + state.elapsedMs + owed.current);
    });
  };
  hold.current = (held) => {
    if (!held) {
      lock.lock(400);
      if (running && paused) resume();
    } else if (running) {
      cancel("one", "go");
      cancelAnimation(flight);
      setBeat(null);
      setPaused(true);
    } else if (beat !== null) ground();
  };
  useOnBackground(() => {
    if (running || beat !== null) ground();
    dispatch({ type: "cancel" });
  });

  const flush = () => {
    const deltaMs = owed.current;
    owed.current = 0;
    if (deltaMs > 0) dispatch({ type: "tick", deltaMs });
  };
  useTicker(
    running && !paused,
    (delta) => {
      owed.current += delta * pace;
      const ms = state.elapsedMs + owed.current;
      const m = multiplierAt(state.level, ms);
      if (m >= state.crashPoint || stakeAt(state.level, m) !== stakeAt(state.level, state.multiplier) || heatAt(state.level, ms) !== heatAt(state.level, state.elapsedMs)) flush();
    },
    33,
  );

  useEffect(() => {
    if (pace > 1 && !paused) fly(LIFT + state.elapsedMs + owed.current);
  }, [pace]);

  const stake = stakeAt(state.level, state.phase === "crashed" || state.phase === "award" ? state.crashPoint : state.multiplier);
  const lastStake = useRef(stake);
  useEffect(() => {
    if (running && stake > lastStake.current) haptic.select();
    lastStake.current = stake;
  }, [stake, running]);

  // Everybody is hammering the screen when it bursts: nothing answers for a good while, in every mode.
  const over = burst(state);
  useLayoutEffect(() => {
    if (!over) return;
    lock.lock(BANG.lock);
    haptic.heavy();
    cancelAnimation(flight);
    if (state.lastPenalties.length > 0) after("slip", calm ? 0 : BANG.slip + 100, haptic.error);
  }, [over]);
  useEffect(() => {
    if (state.phase === "idle" || state.phase === "end") ground();
  }, [state.phase, state.round]);

  const exit = useEvent((playerId: string) => {
    if (!running || paused || state.exits[playerId] || !stillIn(state).some((p) => p.id === playerId)) return;
    flush();
    haptic.confirmed();
    dispatch({ type: "exit", playerId });
  });
  /** Several people can leave at the same instant: each new finger is for the tile under it. */
  const touches = (event: GestureResponderEvent) => {
    for (const touch of event.nativeEvent.changedTouches ?? []) {
      const person = state.players[tileUnder(layout, seats, touch.pageX, touch.pageY)];
      if (person) exit(person.id);
    }
  };
  const give = useEvent((targetId: string) => {
    if (lock.isLocked() || state.phase !== "award") return;
    lock.lock(700);
    haptic.heavy();
    after("slip", calm ? 0 : GIVEN.slip + 100, haptic.error);
    dispatch({ type: "award", targetId });
  });

  const verdict = crashTold(now);
  const found = usePayers(verdict.lines, players, wasted, forfeits);
  const payers = useMemo(() => found.map((p) => (p.player.id === verdict.firstOut ? { ...p, why: g.t("games.crash.firstOut") } : p)), [found, verdict.firstOut, g]);
  const [paper, setPaper] = useState<number | null>(null);
  useEffect(() => setPaper(null), [state.round]);

  if (state.phase === "end") return <LastScene scene={scene} shell={shell} gameId="crash" input={endInput} object={ROCKET_ON_SHELF} record={{ tally: state.bestExit, key: "records.crash" }} onAgain={onAgain} />;

  // --- what the dock holds: tiles from the first beat until the burst has been seen
  const t = told.state;
  const giving = t.phase === "award" ? t.award : null;
  const tiles = beat !== null || running || (burst(state) && !burst(t));
  const dock = tiles ? layout.tiles.dock : giving ? layout.tiles.dock + ASK : frame.dock;
  const tall: Scene = { ...scene, frame: { ...frame, dock } };
  const allOut = boom && verdict.caught.length === 0;
  const inside = new Set(stillIn(state).map((p) => p.id));
  const seatsKey = state.players.map((p) => (inside.has(p.id) ? personTones(p.id).band : "-")).join();
  const heat = running || over ? heatAt(state.level, state.elapsedMs) : 0;
  const caps = stakeAt(state.level, Number.MAX_SAFE_INTEGER);

  // --- the burst, sized around the paper that will lie under it
  const text = allOut ? g.t("games.crash.everyoneOut") : g.t("games.crash.crashedAt", { stake });
  const asked = now.phase === "award";
  const bottom = (asked ? frame.height - layout.tiles.dock - ASK : frame.base) - 12;
  const most = frame.wide ? bottom - frame.head : (bottom - frame.head) * (drunk || frame.low ? 0.68 : 0.62);
  const guess = asked ? 0 : paperHeight(payers.length, theSame(payers).same.length, drunk, most);
  const free = bottom - (paper ?? guess) - frame.head;
  const across = frame.wide ? frame.width * 0.46 : frame.width;
  const words = bigWords(text, Math.min(across - 44, 720), (frame.wide ? frame.base - frame.head : bottom - guess - frame.head) * (allOut ? 0.72 : 0.56), 190 * Math.max(1, frame.scale));
  const middle = frame.head + (frame.wide ? (frame.base - frame.head) / 2 : (bottom - guess - frame.head) * (allOut ? 0.46 : 0.4));
  const wordsTop = middle - (words.lines.length * words.pitch) / 2;
  const slipWidth = frame.wide ? frame.width * 0.48 : Math.min(620, frame.width - 24);
  const at = { x: layout.x, y: running || over ? hullAt(layout, state.elapsedMs, cap) : layout.parked, k: layout.k };

  const status = now.rounds !== null ? g.t("shell.round", { round: now.round, rounds: now.rounds }) : g.t("shell.roundOpen", { round: now.round });
  const wayOn = now.rounds !== null && now.round >= now.rounds ? g.t("end.title") : g.t("games.crash.next");
  const spoken = boom ? text : running ? g.t("games.crash.curve", { stake }) : null;
  const dockKey = tiles ? `tiles-${state.round}` : `${t.round}-${t.phase}`;
  const ground2 = boom ? (allOut ? CALM : DANGER) : { wall: skyAt(state.level, running ? stake : 1), dock: NIGHT };
  return (
    <Stage
      scene={tall}
      shell={shell}
      gameId="crash"
      status={status}
      helpHidden={tiles}
      tones={ground2}
      from={running && stake > 1 ? at : null}
      snap={boom || state.phase === "idle"}
      dockColour={tiles ? NIGHT : boom ? ground2.dock : CALM.dock}
      dockKey={dockKey}
      spoken={spoken}
      front={calm ? null : <Light scene={scene} rocket={at} on={over} />}
      dock={
        tiles ? (
          <View
            style={{ height: layout.tiles.dock - frame.padding }}
            onStartShouldSetResponder={() => running}
            onResponderTerminationRequest={() => false}
            onResponderGrant={touches}
            onResponderStart={touches}
          >
            {state.players.map((p, i) => {
              const spot = layout.tiles.at(i);
              const left = spot.x - (frame.width - Math.min(frame.width, 620)) / 2;
              const out = state.exits[p.id];
              return (
                <Animated.View key={p.id} entering={calm ? undefined : FadeInDown.duration(scaled(220)).delay(scaled(i * 40))} style={[styles.layer, { left, top: spot.y - frame.padding }]}>
                  <ExitTile
                    id={p.id}
                    name={p.name}
                    width={tileWidth(layout.tiles, i, seats)}
                    height={layout.tiles.height}
                    out={out ? g.t("games.crash.exitAt", { stake: stakeAt(state.level, out.multiplier) }) : null}
                    idle={state.sittingOut.includes(p.id)}
                    label={g.t("games.crash.exitFor", { name: p.name })}
                    onExit={exit}
                  />
                </Animated.View>
              );
            })}
          </View>
        ) : giving ? (
          <View>
            <Ask text={g.plural("games.crash.award", giving.sips, { name: players.find((p) => p.id === giving.playerId)?.name ?? "" })} width={Math.min(frame.width, 620) - 32} />
            {t.players.map((p, i) => {
              const spot = layout.tiles.at(i);
              const box = { left: spot.x - (frame.width - Math.min(frame.width, 620)) / 2, top: spot.y - frame.padding + ASK };
              const size = { width: tileWidth(layout.tiles, i, seats), height: layout.tiles.height };
              if (p.id === giving.playerId)
                return (
                  <View key={p.id} style={[styles.layer, styles.empty, box, size, { borderColor: personTones(p.id).band }]}>
                    <Text style={{ fontFamily: FONT.numeral, fontSize: fitSize(p.name, "numeral", size.height * 0.5, size.width - 20), color: personTones(p.id).band }} numberOfLines={1} allowFontScaling={false}>
                      {p.name}
                    </Text>
                  </View>
                );
              return (
                <View key={p.id} style={[styles.layer, box]}>
                  <PersonBoard id={p.id} name={p.name} {...size} largest={56} centred held={lock.locked} label={p.name} calm={calm} onPress={give} />
                </View>
              );
            })}
          </View>
        ) : (
          <>
            {boom ? (
              <MainRow scene={scene} label={wayOn} step={dockKey} onPress={act(() => dispatch({ type: "next" }))} />
            ) : (
              <MainRow scene={scene} label={g.t("games.crash.start")} step={dockKey} onPress={launch} />
            )}
            {frame.wide ? null : (
              <DockLine>
                <DockLink label={g.t("shell.players")} onPress={shell.showPlayers} />
              </DockLine>
            )}
          </>
        )
      }
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        {boom ? null : (
          <Animated.View key={state.round} entering={calm || state.round === 1 ? undefined : FadeInUp.duration(scaled(240))} style={StyleSheet.absoluteFill}>
            <Flight scene={scene} layout={layout} clock={flight} capMs={cap} lit={running || beat === 1 || over} stake={running || over ? stake : 1} heat={heat} seats={seatsKey} word={word} high={running && stake > 1 && stake / caps > 0.5} />
            {state.phase === "idle" && beat === null ? <Crew scene={scene} layout={layout} players={state.players} /> : null}
          </Animated.View>
        )}
        {beat !== null ? <Beat scene={scene} layout={layout} n={beat} /> : null}
        {running && beat === null && Object.keys(state.exits).length === 0 ? <Hint text={g.t("games.crash.hint")} layout={layout} top={frame.head + 14} scale={Math.max(1, frame.scale)} /> : null}
        {running
          ? Object.entries(state.exits)
              .sort((a, b) => a[1].atMs - b[1].atMs)
              .map(([id, out], order) => <Jump key={id} scene={scene} layout={layout} id={id} name={state.players.find((p) => p.id === id)?.name ?? ""} order={order} from={hullAt(layout, out.atMs, cap)} />)
          : null}
        {boom ? (
          <Bang
            key={now.round}
            scene={scene}
            rocket={at}
            middle={middle}
            across={across}
            words={words}
            wordsTop={wordsTop}
            caught={now.players.filter((p) => verdict.caught.includes(p.id))}
            colours={(allOut ? now.players : now.players.filter((p) => verdict.caught.includes(p.id))).map((p) => personTones(p.id).band).join()}
            noseTop={paper !== null && !allOut && !frame.wide && free > 170 && now.phase === "crashed" ? bottom - paper - 58 : null}
          />
        ) : null}
      </View>
      {boom && now.phase === "crashed" && payers.length > 0 ? (
        <SlipSpot
          key={`slip-${now.round}`}
          scene={scene}
          payers={payers}
          seats={now.players.length}
          at={now.award ? GIVEN.slip : BANG.slip}
          left={frame.wide ? frame.width - slipWidth - 14 : (frame.width - slipWidth) / 2}
          width={slipWidth}
          bottom={frame.height - bottom}
          maxHeight={most}
          onLayout={(e) => setPaper(e.nativeEvent.layout.height)}
        />
      ) : null}
    </Stage>
  );
}

interface TileProps {
  id: string;
  name: string;
  width: number;
  height: number;
  /** What it says once they are out. */
  out: string | null;
  /** Sat down during this round: they play the next one. */
  idle: boolean;
  label: string;
  onExit: (id: string) => void;
}

/** A name to hit. The touches are read by the dock: several fingers land at once. */
const ExitTile = memo(function ExitTile({ id, name, width, height, out, idle, label, onExit }: TileProps) {
  const tones = personTones(id);
  const off = out !== null || idle;
  const size = fitSize(name, "numeral", off ? Math.min(30, height * 0.4) : Math.min(58, height * 0.62), width - 30);
  return (
    <View
      accessible
      accessibilityRole="button"
      accessibilityState={{ disabled: off }}
      accessibilityLabel={out ? `${name}, ${out}` : label}
      onAccessibilityTap={() => onExit(id)}
      style={[styles.tile, { width, height }, off ? { backgroundColor: tones.dock, borderColor: tones.band, borderWidth: 2.5, opacity: idle ? 0.5 : 1 } : { backgroundColor: tones.band }]}
    >
      {off ? null : <View style={[styles.shade, { backgroundColor: tones.edge }]} />}
      <Text style={{ fontFamily: FONT.numeral, fontSize: size, lineHeight: size * 1.12, color: off ? tones.band : paint.ink }} numberOfLines={1} allowFontScaling={false}>
        {name}
      </Text>
      {out ? (
        <Text style={[styles.out, { fontSize: fitSize(out, "bold", 18, width - 28) }]} numberOfLines={1} allowFontScaling={false}>
          {out}
        </Text>
      ) : null}
    </View>
  );
});

function Ask({ text, width }: { text: string; width: number }) {
  const size = fitSize(text, "title", 25, width);
  return (
    <Text style={[styles.ask, { fontSize: size, lineHeight: 30 }]} numberOfLines={1} allowFontScaling={false} accessibilityLiveRegion="assertive">
      {text}
    </Text>
  );
}

function Hint({ text, layout, top, scale }: { text: string; layout: CrashLayout; top: number; scale: number }) {
  const width = layout.side - 22;
  const size = Math.min(30 * scale, fitSize(text.split(" ").reduce((a, b) => (b.length > a.length ? b : a), ""), "title", 30 * scale, width));
  const lines = wrapText(text, "title", size, width);
  return (
    <Text style={[styles.hint, { top, width: width + 8, fontSize: size, lineHeight: size * 1.14 }]} allowFontScaling={false}>
      {lines.join("\n")}
    </Text>
  );
}

const styles = StyleSheet.create({
  layer: { position: "absolute" },
  tile: { borderRadius: 12, borderWidth: 3.5, borderColor: paint.ink, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  shade: { position: "absolute", left: 0, right: 0, bottom: 0, height: 8 },
  out: { fontFamily: FONT.bold, color: paint.cream },
  empty: { alignItems: "center", justifyContent: "center", borderWidth: 2.5, borderRadius: 12, opacity: 0.5 },
  ask: { fontFamily: FONT.title, color: paint.cream, paddingHorizontal: 16, height: ASK },
  hint: { position: "absolute", left: 18, fontFamily: FONT.title, color: paint.cream },
});
