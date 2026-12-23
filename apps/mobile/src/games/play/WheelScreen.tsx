import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, FadeIn, FadeOut, runOnJS, useAnimatedReaction, useAnimatedStyle, useDerivedValue, useSharedValue, type SharedValue } from "react-native-reanimated";
import { createWheel, wheelReducer, type PenaltyLine, type WheelState } from "@crew/games";
import { haptic } from "@/motion/haptics";
import { ThemeProvider } from "@/theme";
import { useEngine, useGameUi, useWastedIds } from "../hooks";
import { useGameT } from "../i18n";
import { play, run, useIdle } from "../scene/clock";
import { personTones, TABLE } from "../scene/colours";
import { DockLine, DockLink } from "../scene/Dock";
import type { Key } from "../scene/keys";
import { LEAVE } from "../scene/leave";
import { MainRow } from "../scene/MainRow";
import { Part } from "../scene/Part";
import { LastScene } from "../scene/SceneEnd";
import { SlipSpot } from "../scene/SlipSpot";
import { Stage } from "../scene/Stage";
import { useEvent } from "../scene/useEvent";
import { useScene, type Scene } from "../scene/useScene";
import { useTimers } from "../scene/useTimers";
import { boardText, copiesOf, landing, liftedSlice, pegsOf, RESULT, sampleAt, SPIN, spinTrack, stopAngle, tug, wheelLayout, type Landing, type WheelLayout } from "../scene/wheel/geometry";
import { Bracket, Hole, Hub, LiftedSlice, NameBoard, PointerLeaf, PointerTip, SLICE_ON_SHELF, Stand, WheelFace } from "../scene/wheel/WheelArt";
import { toEnginePlayer, type TablePlayer } from "../store";
import { topOf, type GameEndInput } from "../ui/gameEnd";
import { GameShell, type ShellActions } from "../ui/GameShell";
import { usePayers } from "../ui/penalties";
import { ids, useTable, type GameScreenProps } from "./common";

const TUG_MS = 1_100;
const BOARD: readonly Key[] = [
  { at: 330, sy: 0.2, o: 0, ease: "out" },
  { at: 490, sy: 1, o: 1 },
];

export function WheelScreen({ session, content, onAgain }: GameScreenProps) {
  const ui = useGameUi();
  const table = useTable(session);
  const [state, dispatch] = useEngine(() => createWheel({ players: session.players.map(toEnginePlayer), level: session.level }), wheelReducer);
  const wasted = useWastedIds(table.all);
  const over = state.phase === "end";
  const activeIds = ids(state.players);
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
          <WheelScene
            shell={shell}
            state={state}
            dispatch={dispatch}
            players={table.all}
            wasted={wasted}
            forfeits={content.forfeits}
            hold={hold}
            endInput={{ session, players: table.all, activeIds, ledger: state.ledger, endReason: state.endReason, record: topOf(state.losses, "records.wheel") }}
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
  state: WheelState;
  dispatch: (action: Parameters<typeof wheelReducer>[1]) => void;
  players: readonly TablePlayer[];
  wasted: ReadonlySet<string>;
  forfeits: GameScreenProps["content"]["forfeits"];
  hold: React.RefObject<(held: boolean) => void>;
  endInput: GameEndInput;
  onAgain: GameScreenProps["onAgain"];
  drunk: boolean;
}

const NO_LINES: readonly PenaltyLine[] = [];

function WheelScene({ shell, state, dispatch, players, wasted, forfeits, hold, endInput, onAgain, drunk }: SceneProps) {
  const g = useGameT();
  const scene = useScene(drunk);
  const { frame, calm, still, lock, act } = scene;
  const { after, cancel } = useTimers<"settle" | "land" | "dock">();
  const { phase, round, resultId } = state;
  const layout = useMemo(() => wheelLayout(frame), [frame]);
  const seats = state.players;
  const slices = seats.length * copiesOf(seats.length);

  // --- the wheel, in degrees. A spin is worked out whole, then read back frame by frame.
  const rest = useSharedValue(-180 / slices);
  const spin = useSharedValue<number>(SPIN.length);
  const angles = useSharedValue<number[]>([]);
  const bends = useSharedValue<number[]>([]);
  const idle = useSharedValue(TUG_MS);
  const straighten = useSharedValue(1_000);
  const off = useSharedValue(0);
  const turned = useDerivedValue(() => {
    if (spin.value < SPIN.length && angles.value.length > 0) return sampleAt(angles.value, spin.value);
    const back = Math.min(1, straighten.value / 300);
    return rest.value + off.value * (1 - back) * (1 - back) + tug(idle.value);
  });
  const bent = useDerivedValue(() => (spin.value < SPIN.length && bends.value.length > 0 ? sampleAt(bends.value, spin.value) : 4 * tug(idle.value - 110)));
  const at = useRef(-180 / slices);

  // A click each time the pointer passes from one slice to the next.
  const slice = 360 / slices;
  useAnimatedReaction(
    () => Math.floor(turned.value / slice),
    (current, before) => {
      if (before !== null && current !== before && spin.value > SPIN.wind && spin.value < SPIN.length) runOnJS(haptic.select)();
    },
    [slice],
  );
  useIdle(idle, phase === "idle" && !still, { length: TUG_MS, first: 2_600, every: 4_200, times: 3 });

  const spot = useMemo(() => (phase === "spinning" || phase === "result" ? landing(state.targetDeg, Math.max(1, seats.length)) : null), [phase === "idle", state.targetDeg, round]);
  /** When this spin began, and how far it had gone when a sheet covered it: it waits for everybody to look again. */
  const began = useRef(0);
  const stopped = useRef<number | null>(null);
  const length = calm ? SPIN.calm : SPIN.length;
  const turn = (gone: number) => {
    began.current = Date.now() - gone;
    if (calm) after("land", Math.max(0, length - 60 - gone), () => (rest.value = at.current));
    else run(spin, length, gone);
    lock.lock(length - gone);
    after("settle", length + 20 - gone, () => dispatch({ type: "settle" }));
  };
  hold.current = (held) => {
    if (held) {
      if (phase !== "spinning") return;
      stopped.current = Math.min(length, Date.now() - began.current);
      cancel("settle", "land");
      cancelAnimation(spin);
    } else {
      lock.lock(400);
      if (phase === "spinning" && stopped.current !== null) turn(stopped.current);
      stopped.current = null;
    }
  };
  useLayoutEffect(() => {
    if (phase !== "spinning" || !spot) return;
    const from = at.current;
    const to = stopAngle(spot, from);
    at.current = to;
    straighten.value = 1_000;
    if (!calm) {
      const track = spinTrack(from, to, spot.size, pegsOf(slices));
      angles.value = track.angles;
      bends.value = track.bends;
      rest.value = to;
    }
    turn(0);
    // Somebody came or left: the slices changed, nobody pays for this one.
    return () => {
      cancel("settle", "land");
      spin.value = SPIN.length;
      rest.value = to;
      stopped.current = null;
      lock.free();
    };
  }, [phase, round]);

  // --- the result
  const [shown, setShown] = useState<{ round: number; id: string; spot: Landing; seats: SceneProps["state"]["players"] } | null>(null);
  // What can be tapped changes once the paper has landed, never while everyone looks at the wheel.
  const [landed, setLanded] = useState(false);
  useLayoutEffect(() => {
    if (phase !== "result" || !resultId || !spot) {
      cancel("land", "dock");
      setShown(null);
      setLanded(false);
      return;
    }
    // The slice comes to stand right under the pointer as it is lifted.
    const middle = (0.5 - spot.share) * spot.size;
    at.current -= middle;
    off.value = middle;
    rest.value = at.current;
    if (calm) straighten.value = 1_000;
    else run(straighten, 300);
    lock.lock(calm ? 500 : RESULT.unlock);
    haptic.heavy();
    after("land", calm ? 0 : RESULT.slip + 100, haptic.error);
    after("dock", calm ? 0 : RESULT.dock, () => setLanded(true));
    // As it was when it stopped: whoever leaves now still had their slice.
    setShown({ round, id: resultId, spot, seats });
  }, [phase, round]);

  const payers = usePayers(shown ? state.lastPenalties : NO_LINES, players, wasted, forfeits);
  const chosen = shown ? players.find((p) => p.id === shown.id) : undefined;
  const tones = shown ? personTones(shown.id) : null;
  const wheelStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${turned.value}deg` }] }));
  const spinNow = useEvent(act(() => dispatch({ type: "spin" })));

  if (phase === "end") return <LastScene scene={scene} shell={shell} gameId="wheel" input={endInput} object={SLICE_ON_SHELF} record={{ tally: state.losses, key: "records.wheel" }} onAgain={onAgain} />;

  const { cx, cy, rim, hub, k, pivot } = layout;
  const spinning = phase === "spinning";
  const status = g.t("shell.roundOpen", { round });
  return (
    <Stage
      scene={scene}
      shell={shell}
      gameId="wheel"
      status={status}
      helpHidden={spinning}
      tones={tones ?? TABLE}
      from={shown ? { x: cx, y: cy } : null}
      dockColour={(tones ?? TABLE).dock}
      dockKey={landed ? "paid" : "spin"}
      spoken={chosen ? g.t("games.wheel.picked", { name: chosen.name }) : g.t("games.wheel.wheel", { count: slices })}
      dock={
        <>
          <MainRow scene={scene} label={g.t("games.wheel.spin")} onPress={spinNow} step={`${phase}${round}${landed}`} waiting={spinning || (shown !== null && !landed)} payer={landed ? payers[0] : undefined} />
          {frame.wide ? null : (
            <DockLine>
              <DockLink label={g.t("shell.players")} onPress={shell.showPlayers} />
            </DockLine>
          )}
        </>
      }
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        <Stand layout={layout} width={frame.width} base={frame.base} />
        <Animated.View style={[styles.layer, { left: cx - rim - 4, top: cy - rim - 4 }, wheelStyle]}>
          <WheelFace players={shown?.seats ?? seats} layout={layout} />
          {shown && tones ? (
            <View style={StyleSheet.absoluteFill}>
              <Hole layout={layout} slot={shown.spot.slot} size={shown.spot.size} colour={tones.dock} />
            </View>
          ) : null}
        </Animated.View>
        {shown && chosen && tones ? null : <Pointer k={k} x={cx} y={pivot} bent={bent} />}
        <View style={[styles.layer, { left: cx - 54 * k, top: pivot - 28 * k }]}>
          <Bracket k={k} />
        </View>
        {shown && chosen && tones ? <Chosen key={shown.round} scene={scene} layout={layout} name={chosen.name} id={shown.id} spot={shown.spot} text={g.t("games.wheel.picked", { name: chosen.name })} /> : null}
        <View style={[styles.layer, { left: cx - hub - 4, top: cy - hub - 4 }]}>
          <Hub r={hub} />
        </View>
      </View>
      {phase === "idle" ? <Pressable accessibilityElementsHidden importantForAccessibility="no" onPress={spinNow} style={[styles.layer, { left: cx - rim, top: cy - rim, width: 2 * rim, height: 2 * rim, borderRadius: rim }]} /> : null}
      {shown && payers.length > 0 ? <SlipSpot key={`slip${shown.round}`} scene={scene} payers={payers} seats={seats.length} at={RESULT.slip} {...layout.slip} alone /> : null}
    </Stage>
  );
}

function Pointer({ k, x, y, bent }: { k: number; x: number; y: number; bent: SharedValue<number> }) {
  const leaf = useAnimatedStyle(() => ({ transform: [{ rotate: `${-bent.value * 0.62}deg` }] }));
  const tip = useAnimatedStyle(() => ({ transform: [{ rotate: `${-bent.value * 0.7}deg` }] }));
  return (
    <Animated.View style={[styles.point, { left: x, top: y }, leaf]}>
      <Animated.View style={[styles.point, { left: 0, top: 17 * k }, tip]}>
        <View style={[styles.layer, { left: -20 * k, top: -6 }]}>
          <PointerTip k={k} />
        </View>
      </Animated.View>
      <View style={[styles.layer, { left: -20 * k, top: -3 }]}>
        <PointerLeaf k={k} />
      </View>
    </Animated.View>
  );
}

/** The slice that was chosen comes out of the wheel, the pointer rides up on it, the board says the name. */
function Chosen({ scene, layout, name, id, spot, text }: { scene: Scene; layout: WheelLayout; name: string; id: string; spot: Landing; text: string }) {
  const { calm, reduce, frame } = scene;
  const { cx, cy, rim, lifted, k, pivot, board } = layout;
  const tones = personTones(id);
  const slice = useMemo(() => liftedSlice(name, spot.size, layout, frame.width), [name, spot, layout, frame.width]);
  const words = useMemo(() => boardText(text, layout, frame.width), [text, layout, frame.width]);
  const clock = useSharedValue(calm ? RESULT.length : 0);
  useEffect(() => play(clock, RESULT.length, calm), []);
  const from = (0.5 - spot.share) * spot.size;
  const { sx, sy } = slice.from;
  const rise = lifted - rim * 1.01;
  const keys = useMemo(() => {
    const out = (x: number, y: number): Key[] => [
      { at: 0, x: 0, y: 0, r: from, sx, sy, ease: "lift" },
      { at: 300, x: 2 * x, y: 1.8 * y, r: 0, sx: 1.05, sy: 1.05, ease: "inOut" },
      { at: 440, x, y, sx: 1, sy: 1 },
    ];
    return {
      slice: out(0, 0),
      shadow: out(3, 10),
      pointer: [
        { at: 0, y: 0, ease: "lift" },
        { at: 300, y: -rise * 1.18, ease: "inOut" },
        { at: 440, y: -rise },
      ] satisfies Key[],
    };
  }, [from, sx, sy, rise]);
  const box = lifted + 6;
  const place = { left: cx - box, top: cy - box, width: 2 * box, height: box + 8, transformOrigin: `${box}px ${box}px` };
  const gone = calm ? undefined : LEAVE.shrink;
  const come = reduce ? FadeIn.duration(150) : undefined;
  return (
    <>
      <Animated.View entering={come} exiting={gone} style={[StyleSheet.absoluteFill, { transformOrigin: `${cx}px ${cy}px` }]}>
        <Part clock={clock} keys={keys.shadow} style={place}>
          <LiftedSlice slice={slice} name="" tones={tones} radius={lifted} shadow />
        </Part>
        <Part clock={clock} keys={keys.slice} style={place}>
          <LiftedSlice slice={slice} name={name} tones={tones} radius={lifted} />
        </Part>
      </Animated.View>
      <Animated.View exiting={calm ? undefined : FadeOut.duration(80)} style={[styles.point, { left: cx, top: pivot }]}>
        <Part clock={clock} keys={keys.pointer} style={styles.point}>
          <View style={[styles.layer, { left: -20 * k, top: 17 * k - 6 }]}>
            <PointerTip k={k} />
          </View>
          <View style={[styles.layer, { left: -20 * k, top: -3 }]}>
            <PointerLeaf k={k} />
          </View>
        </Part>
      </Animated.View>
      <Animated.View entering={come} exiting={gone} style={[styles.layer, { left: cx - words.width / 2, top: board.y }]}>
        <Part clock={clock} keys={BOARD} style={{ width: words.width, height: board.height }}>
          <NameBoard text={text} size={words.size} width={words.width} height={board.height} tones={tones} />
        </Part>
        <View style={{ width: words.width, height: board.height }} />
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  layer: { position: "absolute" },
  point: { position: "absolute", width: 0, height: 0 },
});
