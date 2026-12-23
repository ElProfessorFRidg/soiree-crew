import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInUp, SlideInLeft, SlideInRight, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { scaled } from "@crew/design-tokens";
import { GRID_SIDE, GRID_TILES, createMinefield, currentPlayer, hiddenTiles, mathRandom, mergePenalties, minefieldReducer, minesLeft, safeTilesLeft, touchingMines, type MinefieldState, type PenaltyLine, type Player } from "@crew/games";
import { useT } from "@/i18n";
import { haptic } from "@/motion/haptics";
import { ThemeProvider } from "@/theme";
import { useEngine, useGameUi, useWastedIds } from "../hooks";
import { useGameT } from "../i18n";
import { run, useIdle } from "../scene/clock";
import { DANGER, paint, personTones } from "../scene/colours";
import { DockLine, DockLink, DockSay, ThenLine } from "../scene/Dock";
import { later, type Key } from "../scene/keys";
import { LEAVE } from "../scene/leave";
import { MainRow } from "../scene/MainRow";
import { FONT } from "../scene/metrics";
import { Boom } from "../scene/mines/Boom";
import { boardsIn, minesLayout, tileAt, wreckage, type MinesLayout } from "../scene/mines/layout";
import { Block, Crack, MINE_ON_SHELF, Sign, Soil, Well, type Found } from "../scene/mines/MineArt";
import { afterPay, BOOM, gridDone, lastGrid, mineGap, minesHidden, PAY, stepAfter, TILE, TURN, type Step } from "../scene/mines/steps";
import { Part } from "../scene/Part";
import { PersonBoard } from "../scene/PersonBoard";
import { LastScene } from "../scene/SceneEnd";
import { picture } from "../scene/draw";
import { Words } from "../scene/slipParts";
import { SlipSpot } from "../scene/SlipSpot";
import { Stage } from "../scene/Stage";
import { tumbler } from "../scene/things";
import { useEvent } from "../scene/useEvent";
import { useLagged } from "../scene/useLagged";
import { useScene } from "../scene/useScene";
import { useTimers } from "../scene/useTimers";
import { toEnginePlayer, type TablePlayer } from "../store";
import { topOf, type GameEndInput } from "../ui/gameEnd";
import { GameShell, type ShellActions } from "../ui/GameShell";
import { usePayers } from "../ui/penalties";
import { ids, useTable, type GameScreenProps } from "./common";

type Dispatch = (action: Parameters<typeof minefieldReducer>[1]) => void;

export function MinefieldScreen({ session, content, onAgain }: GameScreenProps) {
  const ui = useGameUi();
  const table = useTable(session);
  const [state, dispatch] = useEngine(() => createMinefield({ players: session.players.map(toEnginePlayer), level: session.level, rng: mathRandom }), minefieldReducer);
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
      onStop={() => dispatch({ type: "endGame" })}
      onHold={(held) => hold.current(held)}
      scene={(shell) => (
        <ThemeProvider force="dark">
          <MinesScene
            shell={shell}
            state={state}
            dispatch={dispatch}
            players={table.all}
            wasted={wasted}
            forfeits={content.forfeits}
            hold={hold}
            endInput={{ session, players: table.all, activeIds, ledger: state.ledger, endReason: state.endReason, record: topOf(state.bestTurn, "records.minefield") }}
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
  state: MinefieldState;
  dispatch: Dispatch;
  players: readonly TablePlayer[];
  wasted: ReadonlySet<string>;
  forfeits: GameScreenProps["content"]["forfeits"];
  hold: React.RefObject<(held: boolean) => void>;
  endInput: GameEndInput;
  onAgain: GameScreenProps["onAgain"];
  drunk: boolean;
}

const NO_LINES: readonly PenaltyLine[] = [];
const inTurn = ({ order }: MinefieldState, ahead = 0): Player | undefined => order.players[(order.turn + ahead) % Math.max(1, order.players.length)];

function MinesScene({ shell, state, dispatch, players, wasted, forfeits, hold, endInput, onAgain, drunk }: SceneProps) {
  const g = useGameT();
  const i18n = useT();
  const scene = useScene(drunk);
  const { frame, calm, still, lock, act } = scene;
  const layout = useMemo(() => minesLayout(frame), [frame]);
  hold.current = (held) => {
    if (!held) lock.lock(400);
  };

  // The engine is ahead: `step` is what it knows, `shown` what the drawing has reached, `told` what the buttons say.
  const [step, setStep] = useState<Step>(() => ({ state, pay: null, lag: 0, dock: 0 }));
  if (step.state !== state) setStep(stepAfter(step, state, calm));
  const shown = useLagged(step, step.lag);
  const told = useLagged(shown, shown.dock);
  const now = shown.state;
  const { grid, phase } = now;
  const done = gridDone(now);
  const boom = phase === "boom";
  const giving = phase === "give";

  const { after } = useTimers<"paper">();
  useEffect(() => {
    if (!boom) return;
    haptic.heavy();
    after("paper", calm ? 0 : BOOM.slip + 100 - BOOM.hidden, haptic.error);
  }, [boom]);
  const paid = shown.pay;
  useEffect(() => {
    if (paid) after("paper", calm ? 0 : PAY.slip + 100, haptic.error);
  }, [paid]);
  const payers = usePayers(paid ? paid.lines : boom ? now.lastPenalties : NO_LINES, players, wasted, forfeits);

  const open = useEvent((index: number) => {
    if (lock.isLocked() || (state.phase !== "reveal" && state.phase !== "decide") || state.grid.revealed[index] || step.pay) return;
    const mine = state.grid.mines.includes(index);
    lock.lock(calm ? (mine ? 700 : 400) : mine ? BOOM.unlock : safeTilesLeft(state.grid) === 1 ? TILE.last : TILE.next);
    haptic.select();
    dispatch({ type: "reveal", index });
  });
  const give = useEvent((playerId: string) => {
    if (lock.isLocked() || state.phase !== "give") return;
    lock.lock(drunk || state.sipsToGive === 1 ? (calm ? 700 : PAY.wait + PAY.dock) : 160);
    haptic.select();
    dispatch(drunk ? { type: "give", playerId, all: true } : { type: "give", playerId });
  });
  const goOn = act(() => {
    if (state.phase === "boom") dispatch({ type: "continue" });
    if (gridDone(state)) dispatch({ type: "nextGrid" });
    else setStep((s) => (s.pay ? afterPay(s, calm) : s));
  });

  if (state.phase === "end") return <LastScene scene={scene} shell={shell} gameId="minefield" input={endInput} object={MINE_ON_SHELF} record={{ tally: state.bestTurn, key: "records.minefield" }} onAgain={onAgain} />;

  const whoId = paid?.giverId ?? inTurn(now)?.id ?? "";
  const who = players.find((p) => p.id === whoId) ?? { id: whoId, name: "" };
  const tones = personTones(whoId);
  const extreme = now.level === "extreme";
  const pool = step.state.phase === "give" ? step.state.sipsToGive : step.pay ? 0 : now.sipsToGive;
  const figure = paid ? null : giving ? ({ text: String(pool), of: "sips" } as const) : ({ text: phase === "gridEnd" ? String(grid.mines.length) : extreme ? "?" : String(minesLeft(grid)), of: "mines" } as const);
  const risk = `${extreme ? g.t("games.minefield.minesHidden") : g.plural("games.minefield.mines", minesLeft(grid))}, ${g.plural("games.minefield.tiles", hiddenTiles(grid))}`;

  // --- the tiles. The one under the finger already knows, but does the same as any other for 200 ms.
  const live = state.gridNumber === now.gridNumber ? state : now;
  const unveiled = phase === "gridEnd" || (paid !== null && done) ? minesHidden(now) : [];
  const canTap = (phase === "reveal" || phase === "decide") && !paid;
  const foundAt = (index: number): Found | null => {
    if (!live.grid.revealed[index]) return unveiled.includes(index) ? "left" : null;
    if (live.grid.mines.includes(index)) return "hit";
    const near = touchingMines(live.grid, index);
    // Once it blew up the only number left is the one on the paper.
    return live.level === "normal" && near > 0 && !boom ? near : "tick";
  };
  const tileLabel = (index: number): string => {
    const at = g.t("games.minefield.tile", { row: Math.floor(index / GRID_SIDE) + 1, column: (index % GRID_SIDE) + 1 });
    const mine = grid.mines.includes(index);
    const what = !grid.revealed[index] && !unveiled.includes(index) ? g.t("games.minefield.tileClosed") : mine ? g.t("games.minefield.tileMine") : now.level === "normal" ? g.plural("games.minefield.tileSafe", touchingMines(grid, index)) : g.t("games.minefield.tileSafeNoCount");
    return `${at}, ${what}`;
  };

  const boardArea = { x: layout.field.x + (frame.wide ? 6 : 10), y: layout.field.y + 6, width: layout.field.width - (frame.wide ? 12 : 20), height: frame.base - 10 - layout.field.y - 6 };
  const takers = now.order.players.filter((p) => p.id !== whoId);
  const boards = boardsIn(boardArea, takers.length, 84 * layout.scale);
  const given = Object.fromEntries((step.pay?.lines ?? mergePenalties(step.state.given)).map((line) => [line.playerId, line.sips]));

  // The blast is mounted at the tap, invisible, so that nothing has to be drawn for the first time in the flash.
  const blowing = state.phase === "boom";
  const loser = blowing ? inTurn(state) : undefined;
  const verdict = g.t("games.minefield.boom");
  const ruins = wreckage(verdict, loser?.name ?? "", layout, frame.low);
  const hit = tileAt(layout, state.lastTile ?? 0);

  // --- the dock, once the drawing has said its part
  const t = told.state;
  const waiting = told !== step;
  const end = lastGrid(t) && gridDone(t);
  const wayOn = gridDone(t) ? (end ? g.t("end.title") : g.t("games.minefield.nextGrid")) : g.t("shell.to", { name: (told.pay ? inTurn(t) : inTurn(t, 1))?.name ?? "" });
  const turnKey = `${t.gridNumber}-${t.order.turn}-${t.phase}${told.pay ? "-pay" : ""}`;
  const next = end ? undefined : t.phase === "gridEnd" ? inTurn(t) : inTurn(t, 1);
  let row;
  if (told.pay)
    row = <MainRow scene={scene} label={wayOn} step={turnKey} waiting={waiting} onPress={goOn} second={t.before ? { label: i18n.t("common.undo"), onPress: act(() => dispatch({ type: "takeBack" })) } : null} />;
  else if (t.phase === "boom") row = <MainRow scene={scene} label={wayOn} step={turnKey} waiting={waiting} onPress={goOn} payer={payers[0]} />;
  else if (t.phase === "gridEnd") row = <MainRow scene={scene} label={wayOn} step={turnKey} waiting={waiting} onPress={goOn} />;
  else if (t.phase === "decide") row = <MainRow scene={scene} label={g.t("games.minefield.stop")} step={turnKey} waiting={waiting} onPress={act(() => dispatch({ type: "stop" }))} />;
  else if (t.phase === "give") {
    const name = currentPlayer(t.order)?.name ?? "";
    row = <DockSay height={frame.button}>{step.pay ? g.t("games.minefield.given") : g.plural(drunk ? "games.minefield.giveAll" : "games.minefield.give", t.sipsToGive, { name })}</DockSay>;
  } else row = <DockSay height={frame.button}>{t.tilesThisTurn > 0 ? g.t("games.minefield.openTwo") : g.t("games.minefield.openTile")}</DockSay>;
  const settled = told.pay !== null || t.phase === "boom" || !next;

  const spoken = boom ? `${verdict} ${who.name}` : paid ? null : `${who.name}. ${phase === "gridEnd" ? g.t("games.minefield.gridEnd") : phase === "decide" ? g.t("games.minefield.decide") : risk}`;
  return (
    <Stage
      scene={scene}
      shell={shell}
      gameId="minefield"
      status={now.grids !== null ? g.t("games.minefield.grid", { number: now.gridNumber, total: now.grids }) : null}
      tones={boom ? DANGER : tones}
      snap={boom}
      dockColour={tones.dock}
      dockKey={turnKey}
      spoken={spoken}
      dock={
        <>
          {row}
          {frame.wide ? null : (
            <DockLine>
              {settled ? <DockLink label={g.t("shell.players")} onPress={shell.showPlayers} /> : <ThenLine template={g.t("shell.then")} personId={next.id} name={next.name} onPress={shell.showPlayers} hint={g.t("shell.showPlayers")} />}
            </DockLine>
          )}
        </>
      }
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        {boom ? null : <TurnSign key={`${whoId}-${now.gridNumber}`} id={whoId} name={who.name} figure={figure} layout={layout} stakes={phase === "decide" ? pool : 0} idle={!still && canTap} calm={calm} first={now.gridNumber === 1 && now.order.turn === 0 && !now.lastTile} />}
        <Soil layout={layout} width={frame.width} base={frame.base} shadow="rgba(10,16,14,0.26)" />
      </View>
      <View style={[StyleSheet.absoluteFill, giving && styles.hidden]} pointerEvents={giving ? "none" : "box-none"}>
        {Array.from({ length: GRID_TILES }, (_, index) => (
          <Tile
            key={`${now.gridNumber}-${index}`}
            index={index}
            layout={layout}
            found={foundAt(index)}
            wait={unveiled.includes(index) ? TURN.mines + unveiled.indexOf(index) * mineGap(unveiled.length) : 0}
            calm={calm}
            fresh={now.gridNumber > 1}
            disabled={!canTap || grid.revealed[index] === true}
            label={tileLabel(index)}
            onOpen={open}
          />
        ))}
      </View>
      {giving || boom ? null : <CutText layout={layout} question={!paid && phase === "decide" ? g.t("games.minefield.decide") : null} line={phase === "gridEnd" || (paid && done) ? g.t("games.minefield.gridEnd") : phase === "reveal" && !paid ? risk : null} loud={done} pool={pool} calm={calm} />}
      {giving
        ? takers.map((p, i) => {
            const at = boards.at(i);
            const n = given[p.id] ?? 0;
            const side = i % 2 === 1;
            return (
              <Animated.View key={p.id} entering={calm ? undefined : (side ? SlideInRight : SlideInLeft).duration(scaled(240)).delay(scaled(Math.min(i, 11) * 30))} exiting={calm ? undefined : side ? LEAVE.toRight : LEAVE.toLeft} style={[styles.layer, { left: at.x, top: at.y }]}>
                <PersonBoard id={p.id} name={p.name} width={boards.width} height={boards.height} largest={58 * layout.scale} count={n} dry={p.noAlcohol} held={false} label={n > 0 ? `${p.name}, ${g.plural("shell.penalties", n)}` : p.name} calm={calm} onPress={give} />
              </Animated.View>
            );
          })
        : null}
      {blowing && loser ? (
        <Boom
          key={`${state.gridNumber}-${state.lastTile}`}
          scene={scene}
          layout={layout}
          wreckage={ruins}
          from={{ x: hit.x + layout.tile.width / 2 - layout.blast.x, y: hit.y + layout.tile.height / 2 - layout.blast.y }}
          verdict={verdict}
          loser={loser}
        />
      ) : null}
      {(boom || paid) && payers.length > 0 ? (
        <SlipSpot
          key={boom ? `boom-${now.gridNumber}-${now.lastTile}` : "pay"}
          scene={scene}
          payers={payers}
          seats={now.order.players.length}
          at={boom ? BOOM.slip - BOOM.hidden : PAY.slip}
          left={layout.slip.left}
          width={layout.slip.width}
          bottom={frame.height - (paid && done ? layout.cut.y - 4 : frame.base - 12)}
          maxHeight={(paid && done ? layout.cut.y : frame.base) - (frame.wide ? layout.sign.y + layout.sign.height + 20 : layout.field.y) - 14}
          alone={boom}
        />
      ) : null}
    </Stage>
  );
}

const SWING_MS = 620;

/** The board with the name. It drops in with its turn, and shakes more and more as there is more to lose. */
function TurnSign({ id, name, figure, layout, stakes, idle, calm, first }: { id: string; name: string; figure: React.ComponentProps<typeof Sign>["figure"]; layout: MinesLayout; stakes: number; idle: boolean; calm: boolean; first: boolean }) {
  const { sign } = layout;
  const swing = useSharedValue(SWING_MS);
  const drop = useSharedValue(calm || first ? 340 : 0);
  useEffect(() => {
    if (!calm && !first) run(drop, 340);
  }, []);
  const k = Math.min(6, stakes);
  useIdle(swing, idle, { length: SWING_MS, first: stakes ? 900 : 3_200, every: stakes ? 1_900 - k * 170 : 4_200, times: stakes ? 12 : 2 });
  const reach = 0.9 * (1 + k * 0.45);
  const style = useAnimatedStyle(() => {
    const t = swing.value / SWING_MS;
    const left = 1 - Math.min(1, Math.max(0, (drop.value - 80) / 260));
    return { transform: [{ translateY: -170 * left * left }, { rotate: `${-1 - 6 * left * left + Math.sin(t * Math.PI * 5) * (1 - t) * reach}deg` }] };
  }, [reach]);
  return (
    <Animated.View exiting={calm ? undefined : LEAVE.up} style={[styles.layer, { left: sign.x, top: sign.y, width: sign.width, height: sign.height }]}>
      <Animated.View style={[styles.post, style]}>
        <Sign id={id} name={name} width={sign.width} height={sign.height} figure={figure} />
      </Animated.View>
    </Animated.View>
  );
}

const TREMBLE: readonly Key[] = [
  { at: 0, y: 5 },
  { at: 80, y: 5 },
  { at: 105, x: -2, y: 6, r: -1.2 },
  { at: 130, x: 2, y: 5, r: 1.2 },
  { at: 155, x: -2, y: 6, r: -1.2 },
  { at: 180, x: 1.5, y: 5, r: 0.8 },
  { at: TILE.sink, x: 0, y: 6, r: 0 },
];
const away = (side: 1 | -1): readonly Key[] => [...TREMBLE, { at: 330, x: side * 5, y: -20, r: side * 7, s: 1.08, o: 1 }, { at: TILE.open, x: side * 12, y: -34, r: side * 14, s: 1.02, o: 0 }];
const AWAY = [away(-1), away(1)] as const;
const BLOWN: readonly Key[] = [...TREMBLE, { at: BOOM.blast - 1, o: 1 }, { at: BOOM.blast, o: 0 }];
const CRACKS: readonly Key[] = [{ at: 0, o: 0 }, { at: 79, o: 0 }, { at: 80, o: 1 }];
const FADES: readonly Key[] = [{ at: 0, o: 1 }, { at: 120, o: 1 }, { at: 240, o: 0 }];

interface TileProps {
  index: number;
  layout: MinesLayout;
  found: Found | null;
  /** ms before a mine nobody hit shows itself. */
  wait: number;
  calm: boolean;
  /** A new grid falls into place, row after row. */
  fresh: boolean;
  disabled: boolean;
  label: string;
  onOpen: (index: number) => void;
}

const Tile = memo(function Tile({ index, layout, found, wait, calm, fresh, disabled, label, onOpen }: TileProps) {
  const { x, y } = tileAt(layout, index);
  const { width, height, edge } = layout.tile;
  const [gone, setGone] = useState(found !== null);
  const clock = useSharedValue(0);
  const { after } = useTimers<"gone">();
  const open = found !== null;
  const left = found === "left";
  useLayoutEffect(() => {
    if (!open || gone) return;
    if (calm && !left) return setGone(true);
    const length = left ? wait + 240 : found === "hit" ? BOOM.blast : TILE.open;
    run(clock, length);
    after("gone", length + 20, () => setGone(true));
  }, [open]);
  const keys = useMemo(() => (left ? later(FADES, wait) : found === "hit" ? BLOWN : AWAY[index % 2]!), [left, wait, found, index]);
  const row = Math.floor(index / GRID_SIDE);
  return (
    <Animated.View entering={fresh && !calm ? FadeInUp.duration(scaled(240)).delay(scaled(60 + row * 50)) : undefined} style={[styles.layer, { left: x, top: y, width, height, zIndex: open && !gone ? 2 : 0 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={() => onOpen(index)} style={{ width, height }}>
        {({ pressed }) => (
          <>
            {found !== null ? (
              <View style={styles.layer}>
                <Well width={width} height={height} found={found} />
              </View>
            ) : null}
            {gone && open ? null : (
              <Part clock={clock} keys={open ? keys : STILL} style={{ width, height, top: pressed && !open ? 4 : 0 }}>
                <Block width={width} height={height} edge={edge} index={index} />
                {open && !left ? (
                  <Part clock={clock} keys={CRACKS}>
                    <Crack width={width} height={height} />
                  </Part>
                ) : null}
              </Part>
            )}
          </>
        )}
      </Pressable>
    </Animated.View>
  );
});
const STILL: readonly Key[] = [{ at: 0 }];

/** On the front of the soil: the risk, the question with what there is to lose, or the end of the grid. */
function CutText({ layout, question, line, loud, pool, calm }: { layout: MinesLayout; question: string | null; line: string | null; loud: boolean; pool: number; calm: boolean }) {
  const { cut, scale } = layout;
  const glass = 34 * Math.max(0.9, scale);
  const size = 54 * Math.max(0.9, scale);
  return (
    <View style={[styles.cut, { left: cut.x, top: cut.y + 8, width: cut.width, height: cut.height - 12 }]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      {question ? (
        <>
          <View style={styles.question}>
            <Words text={question} room={cut.width - 36 - (pool ? 96 * Math.max(0.9, scale) : 0)} largest={Math.min(26 * Math.max(0.85, scale), (cut.height - 14) / 2.2)} smallest={16} most={2} colour={paint.cream} />
          </View>
          {pool > 0 ? (
            <Animated.View key={pool} entering={calm ? undefined : FadeInUp.duration(140)} style={styles.pool}>
              <Text style={[styles.count, { fontSize: size, lineHeight: size * 1.1 }]} allowFontScaling={false}>
                {pool}
              </Text>
              {picture(glass + 4, glass * 1.12 + 4, [-(glass + 4) / 2, -(glass * 1.12 + 4) / 2, glass + 4, glass * 1.12 + 4], tumbler(glass))}
            </Animated.View>
          ) : null}
        </>
      ) : line ? (
        <View style={styles.line}>
          <Words text={line} room={cut.width - 36} largest={(loud ? 34 : 23) * Math.max(0.85, scale)} smallest={16} most={loud ? 1 : 2} colour={paint.cream} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { position: "absolute" },
  hidden: { opacity: 0 },
  post: { flex: 1, transformOrigin: "50% 100%" },
  cut: { position: "absolute", flexDirection: "row", alignItems: "center", paddingHorizontal: 18, gap: 12 },
  question: { flex: 1 },
  line: { flex: 1, alignItems: "center" },
  pool: { flexDirection: "row", alignItems: "center", gap: 8 },
  count: { fontFamily: FONT.numeral, color: paint.cream },
});

