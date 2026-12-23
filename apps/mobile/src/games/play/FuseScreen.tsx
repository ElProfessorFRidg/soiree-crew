import { router } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { Easing, FadeInDown, ReduceMotion, useFrameCallback, useReducedMotion, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { createFuse, fuseEscalation, fuseHolder, fuseReducer, fuseTickInterval, mathRandom, PASS_LOCK_MS, type FuseState, type PenaltyLine } from "@crew/games";
import { useT } from "@/i18n";
import { haptic } from "@/motion/haptics";
import { useEco } from "@/power/eco";
import { ThemeProvider } from "@/theme";
import { Switch } from "@/ui/controls";
import { useEngine, useGameUi, useOnBackground, useWastedIds } from "../hooks";
import { useGameT } from "../i18n";
import { BombBoom } from "../scene/bomb/BombBoom";
import { BombGround } from "../scene/bomb/BombGround";
import { BombRig } from "../scene/bomb/BombRig";
import { BombShelf } from "../scene/bomb/BombShelf";
import { crackStep, fractureOf, type Fracture } from "../scene/bomb/geometry";
import { bombLayout } from "../scene/bomb/layout";
import { dangerStep, TIMES } from "../scene/bomb/motion";
import { run, runOnceDrawn, useBombMotion } from "../scene/bomb/useBombMotion";
import { useHeaderInk } from "../scene/bomb/useHeaderInk";
import { paint, personTones } from "../scene/colours";
import { Dock, DockLine, DockLink, DockNote, DockRow, NamePicker, secondaryWidth, SinkButton, ThenLine, DOCK_WIDTH } from "../scene/Dock";
import { FONT } from "../scene/metrics";
import { SceneHeader } from "../scene/SceneHeader";
import { useEvent } from "../scene/useEvent";
import { useSceneLock } from "../scene/useSceneLock";
import { useTimers } from "../scene/useTimers";
import { lastSeen, useSeenCard } from "../seenCards";
import { toEnginePlayer, type NextGame, type TablePlayer } from "../store";
import { useQuickDrink } from "../ui/DrinkFab";
import { SharePicture, topOf, useGameEnd, type GameEndInput } from "../ui/gameEnd";
import { GameShell, type ShellActions } from "../ui/GameShell";
import { usePayers } from "../ui/penalties";
import { ids, useTable, type GameScreenProps } from "./common";

const TICK_MS = 100;
/** A phone that slept does not burn a fuse in one go. */
const MAX_STEP_MS = 250;
/** "2", then "1", then the fuse burns again. */
const COUNT_MS = 1_050;
/** Someone hammering "pass" at the explosion: every tap asks for this much calm more, up to a limit. */
const CALM_AFTER_TAP_MS = 400;
const LONGEST_LOCK_MS = 2_000;
const NO_LINES: readonly PenaltyLine[] = [];

/** The explosion on screen: what the bomb looked like when it went. Outlives its round by the 150 ms it takes to leave. */
interface Boom {
  round: number;
  lines: readonly PenaltyLine[];
  name: string;
  holderId: string;
  cut: Fracture;
  danger: number;
}

export function FuseScreen({ session, content, onAgain }: GameScreenProps) {
  const ui = useGameUi();
  const table = useTable(session);
  const [state, dispatch] = useEngine(
    () => createFuse({ players: session.players.map(toEnginePlayer), level: session.level, content: content.fusePrompts, rng: mathRandom, seen: lastSeen }),
    fuseReducer,
  );
  useSeenCard(state.prompt, session.startedAt);
  const wasted = useWastedIds(table.all);
  const over = state.phase === "end";
  const now = useRef(state);
  now.current = state;

  // A sheet or a question over the game stops the fuse and gives it back with the count.
  const hold = useRef<(held: boolean) => void>(() => undefined);
  const activeIds = ids(state.order.players);
  const reopens = !over || state.endReason === "notEnoughPlayers";

  return (
    <GameShell
      gameId={session.gameId}
      players={table.all}
      activeIds={activeIds}
      ledger={state.ledger}
      over={over}
      onRemovePlayer={(id) => dispatch({ type: "removePlayer", playerId: id })}
      onAddPlayer={reopens ? (p) => dispatch({ type: "addPlayer", player: table.add(p) }) : undefined}
      onStop={() => dispatch({ type: "stop" })}
      onHold={(held) => hold.current(held)}
      scene={(shell) => (
        // The drawing is the same poster by day and by night.
        <ThemeProvider force="dark">
          <FuseScene
            shell={shell}
            state={state}
            now={now}
            dispatch={dispatch}
            players={table.all}
            wasted={wasted}
            forfeits={content.forfeits}
            hold={hold}
            endInput={{ session, players: table.all, activeIds, ledger: state.ledger, endReason: state.endReason, record: topOf(state.bestStreaks, "records.fuse") }}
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
  state: FuseState;
  now: React.RefObject<FuseState>;
  dispatch: (action: Parameters<typeof fuseReducer>[1]) => void;
  players: readonly TablePlayer[];
  wasted: ReadonlySet<string>;
  forfeits: GameScreenProps["content"]["forfeits"];
  hold: React.RefObject<(held: boolean) => void>;
  endInput: GameEndInput;
  onAgain: (next?: NextGame) => void;
  /** Adaptive levels 2 and 3. */
  drunk: boolean;
}

function FuseScene({ shell, state, now, dispatch, players, wasted, forfeits, hold, endInput, onAgain, drunk }: SceneProps) {
  const g = useGameT();
  const i18n = useT();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduce = useReducedMotion();
  const eco = useEco((s) => s.eco);
  const calm = drunk || reduce;
  /** Nothing that moves by itself: a spark that flickers for a whole fuse is not calm. */
  const still = calm || eco;
  const m = useBombMotion();
  const lock = useSceneLock(TIMES.sameTap);
  const { after, cancel } = useTimers<"cross" | "ready" | "arm" | "land" | "clean" | "count" | "resume" | "bang">();
  const addDrink = useQuickDrink();

  const { phase, round, order } = state;
  const burning = phase === "burning";
  const freePass = state.level === "extreme" && !drunk;
  const holder = fuseHolder(state);
  const next = order.players[(order.turn + 1) % Math.max(1, order.players.length)];
  const holderId = holder?.id ?? "";
  const nextId = next?.id ?? "";
  const nameOf = (id: string) => order.players.find((p) => p.id === id)?.name ?? players.find((p) => p.id === id)?.name ?? "";
  const danger = fuseEscalation(state);
  const cut = fractureOf(round);

  const seats = order.players.length;
  const prompt = state.prompt ?? "";
  const rule = g.t("games.fuse.prompt");
  const layout = useMemo(
    () => bombLayout({ width, height, top: insets.top, bottom: insets.bottom, drunk, freePass, players: Math.max(2, seats), prompt, rule }),
    [width, height, insets.top, insets.bottom, drunk, freePass, seats, prompt, rule],
  );
  const ink = useHeaderInk(m, layout, calm, drunk);

  // Phone left on the table: the whole bomb passes. Suggested to someone at level 2 or 3 (dropped phones).
  const [tableStyle, setTableStyle] = useState(drunk);
  const touchBomb = burning && (tableStyle || drunk) && !freePass;

  // --- two bombs: one in play, one ready with the next name on it
  const [stage, setStage] = useState<{ front: 0 | 1; people: readonly [string, string] }>({ front: 0, people: [holderId, nextId] });
  const passed = burning && state.lastPassAtMs !== null ? `${round}:${state.lastPassAtMs}` : null;
  const lastPass = useRef<string | null>(null);
  const rollNow = useRef(false);
  const seat = (front: 0 | 1, first: string, second: string): readonly [string, string] => (front === 0 ? [first, second] : [second, first]);
  useLayoutEffect(() => {
    if (phase === "end") return;
    if (passed && passed !== lastPass.current) {
      lastPass.current = passed;
      rollNow.current = true;
      setStage((s) => {
        const front = s.front === 0 ? 1 : 0;
        return { front, people: seat(front, holderId, s.people[s.front]) };
      });
      after("ready", TIMES.pass, () => {
        const current = now.current;
        const player = current.order.players[(current.order.turn + 1) % current.order.players.length];
        if (player) setStage((s) => ({ ...s, people: seat(s.front, s.people[s.front], player.id) }));
      });
      return;
    }
    // Someone left or came: the names follow, nothing rolls.
    setStage((s) => {
      const second = rollNow.current || m.pass.value < TIMES.pass ? s.people[s.front === 0 ? 1 : 0] : nextId;
      const people = seat(s.front, holderId, second);
      return people[0] === s.people[0] && people[1] === s.people[1] ? s : { ...s, people };
    });
  }, [passed, holderId, nextId, phase]);
  useLayoutEffect(() => {
    if (!rollNow.current) return;
    rollNow.current = false;
    m.front.value = stage.front;
    run(m.pass, TIMES.pass);
  }, [stage]);

  // The dock changes hands as the two bombs cross.
  const [dockOf, setDockOf] = useState({ holderId, nextId });
  useEffect(() => {
    if (passed && passed === lastPass.current && dockOf.holderId !== holderId) after("cross", calm ? TIMES.fade / 2 : TIMES.cross, () => setDockOf({ holderId, nextId }));
    else {
      cancel("cross");
      setDockOf((d) => (d.holderId === holderId && d.nextId === nextId ? d : { holderId, nextId }));
    }
  }, [holderId, nextId, phase]);

  useEffect(() => run(m.enter, TIMES.settle), []);

  // --- the fuse
  const [crack, setCrack] = useState(-1);
  const [step, setStep] = useState(0);
  const counted = useRef(0);
  const owed = useRef(0);
  const quietUntil = useRef(0);
  const burn = useCallback(() => {
    const at = Date.now();
    owed.current += Math.min(MAX_STEP_MS, at - counted.current);
    counted.current = at;
    // It never blows between two people: the bomb arrives first, then the time it took is counted.
    if (at < quietUntil.current) return;
    const deltaMs = owed.current;
    owed.current = 0;
    dispatch({ type: "tick", deltaMs });
  }, [dispatch]);
  useEffect(() => {
    if (!burning) return;
    counted.current = Date.now();
    const timer = setInterval(burn, TICK_MS);
    return () => clearInterval(timer);
  }, [burning, burn]);
  useEffect(() => {
    if (phase === "idle") return;
    m.danger.value = withTiming(danger, { duration: TICK_MS, easing: Easing.linear, reduceMotion: ReduceMotion.Never });
  }, [danger, phase, m]);
  // A call or a locked screen stops the fuse; nobody gains from it, the holder keeps the bomb.
  useOnBackground(() => dispatch({ type: "pause" }));

  // Ticks, faster as the danger grows (never from the real fuse). Everything that changes, changes on a tick.
  const first = useRef(0);
  useEffect(() => {
    if (!burning) return;
    let timer: ReturnType<typeof setTimeout>;
    let seen = dangerStep(fuseEscalation(now.current));
    const tick = () => {
      const felt = fuseEscalation(now.current);
      haptic.select();
      m.lean.value = -m.lean.value;
      run(m.tick, 1_000);
      setCrack(crackStep(felt, fractureOf(now.current.round)));
      const level = dangerStep(felt);
      if (level !== seen) {
        seen = level;
        setStep(level);
        run(m.step, 1_000);
      }
      timer = setTimeout(tick, fuseTickInterval(now.current.level, felt, mathRandom));
    };
    timer = setTimeout(tick, first.current);
    return () => clearTimeout(timer);
  }, [burning, now, m]);
  const clock = useFrameCallback((frame) => {
    m.now.value += Math.min(64, frame.timeSincePreviousFrame ?? 16);
  }, false);
  useEffect(() => clock.setActive(burning && !still), [burning, still, clock]);
  useEffect(() => {
    m.paused.value = phase === "paused";
  }, [phase, m]);

  // --- stop and start again
  const [count, setCount] = useState<number | null>(null);
  const stopCount = useCallback(() => {
    cancel("count", "resume");
    setCount(null);
  }, [cancel]);
  const resume = useCallback(() => {
    if (now.current.phase !== "paused") return;
    setCount(2);
    after("count", COUNT_MS, () => setCount(1));
    after("resume", 2 * COUNT_MS, () => {
      setCount(null);
      first.current = 350;
      // The rules refuse a pass for a moment after the last one, in fuse time: what is left of it is still to come.
      const { elapsedMs, lastPassAtMs } = now.current;
      lock.lock(Math.max(300, lastPassAtMs === null ? 0 : PASS_LOCK_MS + 100 - (elapsedMs + owed.current - lastPassAtMs)));
      dispatch({ type: "resume" });
    });
  }, [after, dispatch, lock, now]);
  useOnBackground(stopCount);
  useEffect(() => {
    if (phase !== "paused") stopCount();
  }, [phase, stopCount]);
  const giveBack = useRef(false);
  hold.current = (held) => {
    if (held) {
      giveBack.current ||= burning || count !== null;
      stopCount();
      dispatch({ type: "pause" });
      return;
    }
    lock.lock(TIMES.sameTap);
    if (giveBack.current) resume();
    giveBack.current = false;
  };

  // --- the explosion
  const [boom, setBoom] = useState<Boom | null>(null);
  const [landed, setLanded] = useState(false);
  const [tapped, setTapped] = useState(false);
  const boomAt = useRef(0);
  const payers = usePayers(boom?.lines ?? NO_LINES, players, wasted, forfeits);
  useLayoutEffect(() => {
    if (phase !== "exploded" || boom) return;
    setLanded(false);
    setTapped(false);
    boomAt.current = Date.now();
    lock.lock(TIMES.boom);
    setBoom({ round, lines: state.lastPenalties, name: nameOf(holderId), holderId, cut, danger });
  }, [phase, boom]);
  const boomRound = boom?.round ?? null;
  // The burst is drawn ahead, once the lighting is over, then kept for the rounds to come.
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (burning && !armed) after("arm", TIMES.light + 200, () => setArmed(true));
  }, [burning]);
  useLayoutEffect(() => {
    if (boomRound === null) {
      m.boom.value = -1;
      m.leave.value = -1;
      return;
    }
    if (drunk && !reduce) m.boom.value = TIMES.boom;
    else runOnceDrawn(m.boom, TIMES.boom);
    after("bang", calm ? 0 : TIMES.burst, haptic.heavy);
    after("land", TIMES.slip, () => {
      setLanded(true);
      haptic.error();
    });
  }, [boomRound]);
  const calmDown = () => {
    if (phase !== "exploded" || !lock.isLocked()) return;
    const start = boomAt.current;
    const at = Date.now();
    setTapped(true);
    lock.lock(Math.min(start + LONGEST_LOCK_MS, Math.max(start + TIMES.boom + CALM_AFTER_TAP_MS, at + CALM_AFTER_TAP_MS)) - at);
  };

  // What is left of a round rides out on the next bomb.
  useLayoutEffect(() => {
    if (!boom || phase === "exploded") return;
    cancel("bang", "land");
    m.leave.value = 0;
    if (drunk && !reduce) m.leave.value = TIMES.leave;
    else run(m.leave, TIMES.leave);
    after("clean", drunk && !reduce ? 0 : TIMES.leave + 34, () => setBoom(null));
  }, [phase]);
  // A new round, or the same one again: a game that ran out of players starts over when someone comes back.
  const lastPhase = useRef(phase);
  useLayoutEffect(() => {
    const before = lastPhase.current;
    lastPhase.current = phase;
    if (phase !== "idle" || before === "idle") return;
    m.light.value = -1;
    m.danger.value = 0;
    m.arrival.value = 2;
    setCrack(-1);
    setStep(0);
    run(m.enter, TIMES.roll);
  }, [phase, m]);

  // --- what a hand can do
  const act = (move: () => void) => () => {
    if (lock.isLocked()) return;
    lock.lock(TIMES.sameTap);
    move();
  };
  const light = act(() => {
    haptic.select();
    first.current = TIMES.light + 400;
    owed.current = 0;
    quietUntil.current = 0;
    m.danger.value = 0;
    if (drunk && !reduce) m.light.value = TIMES.light;
    else run(m.light, TIMES.light);
    dispatch({ type: "light" });
  });
  const pass = useEvent((targetId?: string) => {
    if (lock.isLocked()) return;
    burn();
    if (now.current.phase !== "burning") return;
    lock.lock(TIMES.sameTap);
    haptic.select();
    quietUntil.current = Date.now() + TIMES.rest;
    dispatch(targetId ? { type: "pass", targetId } : { type: "pass" });
  });
  const nextRound = act(() => dispatch({ type: "nextRound" }));

  const end = phase === "end";
  const lastOne = state.rounds !== null && round >= state.rounds;
  const status = end ? null : state.rounds !== null ? g.t("shell.round", { round, rounds: state.rounds }) : g.t("shell.roundOpen", { round });
  const showing = boom ? boom.holderId : dockOf.holderId;
  const [slotA, slotB] = stage.people;
  const floors = useMemo(() => [personTones(slotA), personTones(slotB)] as const, [slotA, slotB]);
  const worst = end ? [...endInput.players].sort((a, b) => (state.ledger[b.id] ?? 0) - (state.ledger[a.id] ?? 0))[0]?.id : undefined;
  const dockTones = personTones(worst ?? showing);
  const word = phase === "paused" ? (count === null ? g.t("games.fuse.paused") : String(count)) : null;

  const room = Math.min(width, DOCK_WIDTH) - 32 - 26;
  const main = { height: layout.button, big: drunk, held: lock.locked, step: `${phase}${round}` };
  const passLabel = g.t("games.fuse.pass", { name: nameOf(dockOf.nextId) });
  // The buttons on the slip have the lock of all the others: a double tap must not draw a forfeit and swap it.
  const guarded = payers.map((p) => ({ ...p, draw: p.draw && act(p.draw), swap: p.swap && act(p.swap) }));
  const payer = boom && payers.length === 1 ? payers[0] : undefined;
  const forfeitLabel = payer?.draw ? g.t("penalty.drawForfeit") : payer?.swap ? g.t("penalty.another") : null;
  const passTo = useCallback((name: string) => g.t("games.fuse.pass", { name }), [g]);
  const onBack = useEvent(shell.back);
  const onHelp = useEvent(shell.showRules);
  const onPlayers = useEvent(shell.showPlayers);
  const onDrink = useEvent(addDrink);
  const onHome = useEvent(() => shell.goHome?.());
  const canGoHome = shell.goHome !== null;
  const home = useMemo(() => (canGoHome ? { label: g.t("shell.headHome"), onPress: onHome } : null), [canGoHome, g, onHome]);
  const labels = useMemo(() => ({ back: i18n.t("common.back"), help: g.t("shell.showRules"), players: g.t("shell.showPlayers"), drink: g.t("shell.addDrink") }), [i18n, g]);
  const then = (template: string, id: string) => <ThenLine template={template} personId={id} name={nameOf(id)} onPress={onPlayers} hint={g.t("shell.showPlayers")} />;

  let dock = null;
  if (phase === "idle") {
    dock = (
      <>
        <DockRow>
          <SinkButton {...main} label={g.t("games.fuse.light")} room={room} onPress={light} />
        </DockRow>
        {layout.wide ? null : (
          <DockLine>
            {then(g.t("shell.then"), dockOf.nextId)}
            {freePass || drunk ? null : (
              <View style={styles.table}>
                <Text style={styles.tableText} numberOfLines={2} maxFontSizeMultiplier={1.15}>
                  {g.t("games.fuse.tableStyle")}
                </Text>
                <Switch value={tableStyle} onValueChange={setTableStyle} accessibilityLabel={g.t("games.fuse.tableStyle")} />
              </View>
            )}
          </DockLine>
        )}
      </>
    );
  } else if (burning && freePass) {
    dock = <NamePicker title={g.t("games.fuse.pickTarget")} players={order.players} holderId={dockOf.holderId} grid={layout.grid} width={width} held={lock.locked} label={passTo} onPick={pass} />;
  } else if (burning) {
    dock = (
      <>
        <DockRow>
          <SinkButton {...main} label={passLabel} room={room} onPress={() => pass()} />
        </DockRow>
        {touchBomb && !layout.wide ? (
          <DockLine>
            <DockNote>{g.t("games.fuse.tap")}</DockNote>
          </DockLine>
        ) : null}
      </>
    );
  } else if (phase === "paused") {
    dock = (
      <>
        <DockRow>
          <SinkButton {...main} held={lock.locked || count !== null} waiting={count !== null} label={g.t("games.fuse.resume")} room={room} onPress={act(resume)} />
        </DockRow>
        {layout.wide ? null : <DockLine>{then(g.t("shell.then"), dockOf.nextId)}</DockLine>}
      </>
    );
  } else if (phase === "exploded" && boom && landed) {
    // Up with the slip; they answer once it is still.
    const wait = { held: lock.locked && tapped, waiting: lock.locked && tapped };
    dock = (
      <Animated.View entering={calm ? undefined : FadeInDown.duration(160)}>
        <DockRow>
          {payer && forfeitLabel ? (
            <SinkButton
              {...main}
              {...wait}
              kind="secondary"
              label={forfeitLabel}
              accessibilityLabel={g.t(payer.draw ? "penalty.drawForfeitFor" : "penalty.anotherFor", { name: payer.player.name })}
              room={room}
              onPress={act(() => (payer.draw ?? payer.swap)?.())}
            />
          ) : null}
          <SinkButton {...main} {...wait} label={lastOne ? g.t("end.title") : g.t("games.fuse.nextRound")} room={room - (payer && forfeitLabel ? 12 + secondaryWidth(forfeitLabel, drunk) : 0)} onPress={nextRound} />
        </DockRow>
        {lastOne || layout.wide ? null : <DockLine>{then(g.t("games.fuse.relit"), holderId)}</DockLine>}
      </Animated.View>
    );
  }

  return (
    <View style={[StyleSheet.absoluteFill, styles.scene]} onTouchStart={calmDown}>
      {/* The words on the drawing, for a screen reader: who has it, on what, then who pays. */}
      {end ? null : (
        <View
          style={[styles.spoken, { top: layout.head, height: layout.floor - layout.head }]}
          pointerEvents="none"
          accessible
          accessibilityLiveRegion="assertive"
          accessibilityLabel={boom && phase === "exploded" ? g.t("games.fuse.boom", { name: boom.name }) : word === g.t("games.fuse.paused") ? word : `${g.t("games.fuse.holder", { name: nameOf(holderId) })}. ${prompt}. ${rule}`}
        />
      )}
      <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden={!end} importantForAccessibility={end ? "auto" : "no-hide-descendants"} aria-hidden={!end}>
        <BombGround motion={m} layout={layout} wall={personTones(worst ?? stage.people[stage.front]).wall} floors={floors} step={step} calm={calm} reduce={reduce} bare={end} />
      </View>
      {end ? <FuseEnd input={endInput} state={state} layout={layout} motion={m} calm={calm} onAgain={onAgain} lock={lock} drunk={drunk} dockColour={dockTones.dock} /> : null}
      {!end && (armed || boom) ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
          <BombBoom.Back motion={m} layout={layout} calm={calm} reduce={reduce} />
        </View>
      ) : null}
      {boom ? (
        <BombBoom.Behind key={`back${boom.round}`} motion={m} layout={layout} calm={calm} reduce={reduce} boom={boom} payers={guarded} big={drunk} locked={lock.locked} buttons={landed} shout={g.t("games.fuse.shout")} on={g.t("games.fuse.shoutOn", { name: boom.name })} />
      ) : null}
      {end ? null : (
        <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
          {([0, 1] as const).map((slot) => (
            <BombRig
              key={slot}
              slot={slot}
              motion={m}
              layout={layout}
              name={nameOf(stage.people[slot])}
              tones={personTones(stage.people[slot])}
              cut={cut}
              crack={crack}
              word={slot === stage.front ? word : null}
              calm={calm}
              reduce={still}
            />
          ))}
        </View>
      )}
      {touchBomb ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={passLabel}
          onPressIn={() => {
            if (!lock.isLocked()) run(m.press, 90);
          }}
          onPress={() => pass()}
          style={{ position: "absolute", left: layout.cx - layout.radius, top: layout.cy - layout.radius, width: 2 * layout.radius, height: 2 * layout.radius - 8, borderRadius: layout.radius }}
        />
      ) : null}
      {end ? null : (
        <Dock height={burning && freePass ? layout.dockGrid : layout.dock} colour={dockTones.dock} padding={burning && freePass ? 14 : layout.padding}>
          {dock}
        </Dock>
      )}
      {boom && !landed && !calm ? <BombBoom.InFront key={`front${boom.round}`} motion={m} layout={layout} boom={boom} /> : null}
      <SceneHeader
        top={layout.headTop}
        title={g.t("games.fuse.name")}
        status={status}
        ink={ink}
        drunk={drunk}
        helpHidden={burning || phase === "paused" || (phase === "exploded" && !landed)}
        onBack={onBack}
        onHelp={onHelp}
        onPlayers={onPlayers}
        onDrink={onDrink}
        home={home}
        labels={labels}
      />
    </View>
  );
}

interface EndProps {
  input: GameEndInput;
  state: FuseState;
  layout: ReturnType<typeof bombLayout>;
  motion: ReturnType<typeof useBombMotion>;
  calm: boolean;
  onAgain: (next?: NextGame) => void;
  lock: ReturnType<typeof useSceneLock>;
  drunk: boolean;
  dockColour: string;
}

function FuseEnd({ input, state, layout, motion, calm, onAgain, lock, drunk, dockColour }: EndProps) {
  const g = useGameT();
  const end = useGameEnd(input);
  const again = () => {
    if (!lock.isLocked()) onAgain({ seats: input.players.map((p) => p.id), gone: end.gone });
  };
  return (
    <>
      <BombShelf end={end} streaks={state.bestStreaks} notEnough={state.endReason === "notEnoughPlayers"} layout={layout} motion={motion} calm={calm} />
      <Dock height={layout.dock} colour={dockColour} padding={layout.padding}>
        <DockRow>
          <SinkButton label={g.t("end.again")} height={layout.button} big={drunk} held={lock.locked} room={Math.min(layout.width, DOCK_WIDTH) - 58} onPress={again} />
        </DockRow>
        {layout.wide ? null : (
          <DockLine>
            <DockLink label={g.t("end.share")} disabled={end.sharing} onPress={end.share} />
            <DockLink label={g.t("end.otherGames")} onPress={() => router.replace("/(tabs)/games")} />
          </DockLine>
        )}
      </Dock>
      <SharePicture end={end} session={input.session} />
    </>
  );
}

const styles = StyleSheet.create({
  scene: { backgroundColor: paint.ink, overflow: "hidden" },
  spoken: { position: "absolute", left: 0, right: 0 },
  table: { flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 1 },
  tableText: { fontFamily: FONT.body, fontSize: 14, lineHeight: 17, color: paint.softCream, textAlign: "right", maxWidth: 124 },
});
