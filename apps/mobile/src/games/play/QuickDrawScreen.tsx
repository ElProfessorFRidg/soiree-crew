import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createLocalTransport, createPicture, createQuickDraw, mathRandom, nextDrawer, quickDrawReducer, timeLeftMs, type PenaltyLine, type QuickDrawAction, type QuickDrawState } from "@crew/games";
import { joinNames } from "@crew/units";
import { haptic } from "@/motion/haptics";
import { ThemeProvider } from "@/theme";
import { useEngine, useGameUi, useTicker, useWastedIds } from "../hooks";
import { useGameT } from "../i18n";
import { DANGER, personTones } from "../scene/colours";
import { DOCK_WIDTH, DockLine, DockLink, DockRow, DockSay, DockTitle, NamePicker, SinkButton, ThenLine } from "../scene/Dock";
import { MainRow } from "../scene/MainRow";
import { brokenLayout, drawLayout, foundLayout, readyLayout } from "../scene/pencil/layout";
import { Board, Broken, Found, Ready } from "../scene/pencil/Pads";
import { PENCIL_ON_SHELF } from "../scene/pencil/PencilArt";
import { BREAK, BROKEN, FOUND, GO } from "../scene/pencil/steps";
import { INKS, Panel, Tools } from "../scene/pencil/Tools";
import type { Person } from "../scene/safe/Safes";
import { LastScene } from "../scene/SceneEnd";
import { useLook } from "../scene/secret/useLook";
import { SlipSpot } from "../scene/SlipSpot";
import { Stage } from "../scene/Stage";
import { useEvent } from "../scene/useEvent";
import { useLagged } from "../scene/useLagged";
import { SAME_TAP, useScene } from "../scene/useScene";
import { useTimers } from "../scene/useTimers";
import { lastSeen, useSeenCard } from "../seenCards";
import { toEnginePlayer, type TablePlayer } from "../store";
import { topOf, type GameEndInput } from "../ui/gameEnd";
import { GameShell, type ShellActions } from "../ui/GameShell";
import { usePayers } from "../ui/penalties";
import { ids, useTable, type GameScreenProps } from "./common";

/** Quick Draw on one phone (O-63): somebody draws a word against the clock, everybody else shouts. */
export function QuickDrawScreen({ session, content, onAgain }: GameScreenProps) {
  const ui = useGameUi();
  const table = useTable(session);
  const [state, dispatch] = useEngine(
    () => createQuickDraw({ players: session.players.map(toEnginePlayer), level: session.level, content: content.drawWords, rng: mathRandom, seen: lastSeen }),
    quickDrawReducer,
  );
  useSeenCard(state.word, session.startedAt);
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
          <DrawScene
            shell={shell}
            state={state}
            dispatch={dispatch}
            players={table.all}
            wasted={wasted}
            forfeits={content.forfeits}
            hold={hold}
            endInput={{ session, players: table.all, activeIds, ledger: state.ledger, endReason: state.endReason, record: topOf(state.scores, "records.quickDraw") }}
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
  state: QuickDrawState;
  dispatch: (action: QuickDrawAction) => void;
  players: readonly TablePlayer[];
  wasted: ReadonlySet<string>;
  forfeits: GameScreenProps["content"]["forfeits"];
  hold: React.RefObject<(held: boolean) => void>;
  endInput: GameEndInput;
  onAgain: GameScreenProps["onAgain"];
  drunk: boolean;
}

const NO_LINES: readonly PenaltyLine[] = [];
/** A word left open on the table is no longer a secret. */
const OPEN_FOR = 5_000;
const OPEN_FOR_DRUNK = 8_000;
/** A panel that has no room for the question next to the way back. */
const NARROW = 340;

function DrawScene({ shell, state, dispatch, players, wasted, forfeits, hold, endInput, onAgain, drunk }: SceneProps) {
  const g = useGameT();
  const scene = useScene(drunk);
  const { frame, calm, lock, act } = scene;
  const { after, cancel } = useTimers<"open" | "first" | "second" | "paper">();
  const [covered, setCovered] = useState(false);
  const { phase, turnNumber, order, word } = state;
  const drawing = phase === "drawing";
  const decided = phase === "found" || phase === "timeUp";

  const nameOf = (id: string | null) => players.find((p) => p.id === id)?.name ?? "";
  const personOf = (id: string | null): Person => ({ id: id ?? "", name: nameOf(id) });
  const drawer = personOf(state.drawerId);
  const winner = personOf(state.guesserId);
  const seats = useMemo(() => order.players.map((p) => personOf(p.id)), [order.players, players]);

  // --- the word, under its cover
  const turn = String(turnNumber);
  const [seenTurn, setSeenTurn] = useState("");
  const seen = seenTurn === turn;
  const firstTurn = useRef(turn).current === turn;
  const look = useLook({ who: turn, enabled: phase === "ready" && !covered, taps: true, isLocked: lock.isLocked, onSeen: () => setSeenTurn(turn) });
  hold.current = (held) => {
    setCovered(held);
    if (held) look.shut();
    else lock.lock(400);
  };
  useEffect(() => {
    if (look.open) after("open", drunk ? OPEN_FOR_DRUNK : OPEN_FOR, look.shut);
    else cancel("open");
  }, [look.open, word]);

  // --- the sheet and what is on it
  const [transport] = useState(createLocalTransport);
  const [picture] = useState(() => createPicture(transport));
  const [colour, setColour] = useState(INKS[0]!.colour);
  useLayoutEffect(() => {
    picture.clean();
    setColour(INKS[0]!.colour);
  }, [turnNumber]);
  // Somebody has found it, and there are too many names to show them all the time: the clock waits.
  const [asked, setAsked] = useState("");
  const asking = drawing && asked === turn;
  useTicker(drawing && !covered && !asking, (delta) => dispatch({ type: "tick", deltaMs: delta }), 200);
  const count = Math.ceil(timeLeftMs(state) / 1000);

  // --- where everything goes. A sheet keeps its shape, and its panel, from the first line to the wall.
  const kept = useRef({ turn: "", seats: 0, ratio: undefined as number | undefined });
  if (kept.current.turn !== turn || phase === "ready") kept.current = { turn, seats: order.players.length, ratio: undefined };
  const { seats: planned, ratio } = kept.current;
  const ready = useMemo(() => readyLayout(frame), [frame]);
  const board = useMemo(() => drawLayout(frame, planned, drunk, ratio), [frame, planned, drunk, ratio]);
  if (phase !== "ready") kept.current.ratio ??= board.canvas.width / board.canvas.height;
  const payers = usePayers(phase === "timeUp" ? state.lastPenalties : NO_LINES, players, wasted, forfeits);
  const only = payers[0];
  const paper = drunk ? 116 : frame.low || frame.wide ? 86 : 100;
  const upFor = g.t("games.quickDraw.timeUpFor", { name: drawer.name });
  const onWall = useMemo(() => foundLayout(frame, board.canvas), [frame, board]);
  const broken = useMemo(() => brokenLayout(frame, board.canvas, upFor, paper), [frame, board, upFor, paper]);

  // --- the end of a turn
  const step = `${turn}-${phase}`;
  useLayoutEffect(() => {
    if (!decided) return;
    setAsked("");
    if (phase === "found") {
      haptic.heavy();
      after("first", calm ? 0 : FOUND.lands, haptic.confirmed);
    } else {
      lock.lock(calm ? SAME_TAP : BROKEN.lock);
      after("first", calm ? 0 : BREAK, haptic.heavy);
      if (only) after("paper", calm ? 0 : BROKEN.slip + 100, haptic.error);
    }
  }, [step]);
  const times = phase === "found" ? FOUND : BROKEN;
  const saying = useLagged(state, decided && !calm ? times.dock : 0);
  const fallen = useLagged(step, decided && !calm ? (phase === "found" ? FOUND.falls : BREAK) : 0) === step;

  const start = act(() => dispatch({ type: "start" }));
  const pick = useEvent((guesserId: string) => act(() => dispatch({ type: "found", guesserId }), calm ? undefined : FOUND.lock)());
  const undo = useEvent(() => picture.undo());
  const wipe = useEvent(() => picture.wipe());

  if (phase === "end") return <LastScene scene={scene} shell={shell} gameId={endInput.session.gameId} input={endInput} object={PENCIL_ON_SHELF} record={{ tally: state.scores, key: "records.quickDraw" }} onAgain={onAgain} />;

  const drawerTones = personTones(drawer.id);
  const tones = !decided || !fallen ? drawerTones : phase === "found" ? personTones(winner.id) : DANGER;
  const was = g.t("games.quickDraw.itWas", { word });
  const found = g.t("games.quickDraw.found", { name: winner.name });
  const points = g.t("games.quickDraw.bothScore", { names: joinNames([winner.name, drawer.name], g.language) });
  const next = nextDrawer(state);
  const nextPerson = next ? personOf(next.id) : null;

  // --- the dock. Two sentences are two lines.
  const peek = g.t("games.quickDraw.peek").replace(". ", ".\n");
  const t = saying.phase === "end" ? state : saying;
  const behind = t !== state && decided;
  const row = { scene, step, waiting: behind };
  const wayOn = nextPerson ? g.t("games.quickDraw.drawsNext", { name: nextPerson.name }) : g.t("end.title");
  // Whoever drew has left with the pencil: there is no turn to go back to.
  const wrong = phase === "found" && !behind && order.players.some((p) => p.id === state.drawerId) ? { label: g.t("games.quickDraw.notThem", { name: winner.name }), onPress: act(() => dispatch({ type: "undoFound" })) } : null;
  const buttons =
    phase === "ready" ? (
      seen ? (
        <MainRow {...row} label={g.t("games.quickDraw.start")} onPress={start} />
      ) : (
        <DockRow>
          <DockSay height={frame.button}>{peek}</DockSay>
        </DockRow>
      )
    ) : decided && !behind ? (
      <MainRow {...row} label={wayOn} onPress={act(() => dispatch({ type: "next" }))} payer={phase === "timeUp" ? only : undefined} second={frame.wide ? wrong : null} />
    ) : (
      <DockRow>
        <DockSay height={frame.button}> </DockSay>
      </DockRow>
    );
  const line = (() => {
    if (frame.wide || drawing || behind) return null;
    if (wrong) return <DockLink label={wrong.label} onPress={wrong.onPress} disabled={lock.locked} />;
    if (phase === "ready" && nextPerson) return <ThenLine template={g.t("shell.then")} personId={nextPerson.id} name={nextPerson.name} onPress={shell.showPlayers} hint={g.t("shell.showPlayers")} />;
    return <DockLink label={g.t("shell.players")} onPress={shell.showPlayers} />;
  })();

  const picker = { title: g.t("games.quickDraw.whoFound"), players: seats, holderId: drawer.id, width: board.panel.width, held: lock.locked, label: (name: string) => name, onPick: pick };
  const panel = drawing ? (
    <Panel key={asking ? "names" : "tools"} scene={scene} layout={board} colour={drawerTones.dock} height={asking ? board.asking.height : undefined}>
      {asking ? (
        <>
          <DockLine>
            {board.panel.width < NARROW ? null : <DockTitle>{picker.title}</DockTitle>}
            <DockLink label={g.t("games.quickDraw.keepDrawing")} disabled={lock.locked} onPress={act(() => setAsked(""))} />
          </DockLine>
          <NamePicker {...picker} title={undefined} grid={board.asking.grid} />
        </>
      ) : (
        <>
          <Tools height={board.tool} width={board.panel.width} colour={colour} ground={drawerTones.dock} onColour={setColour} onUndo={undo} onWipe={wipe} />
          {board.crowd ? (
            <DockRow>
              <SinkButton label={g.t("games.quickDraw.someoneFound")} height={board.button} big={drunk} held={lock.locked} room={Math.min(board.panel.width, DOCK_WIDTH) - 58} onPress={act(() => setAsked(turn))} />
            </DockRow>
          ) : (
            <NamePicker {...picker} grid={board.grid} />
          )}
        </>
      )}
    </Panel>
  ) : null;

  const spoken = look.open ? `${g.t("games.quickDraw.word")}. ${word}` : phase === "found" ? `${found} ${was} ${points}` : phase === "timeUp" ? `${upFor} ${was}` : null;
  return (
    <Stage
      scene={scene}
      shell={shell}
      gameId={endInput.session.gameId}
      status={g.t("games.quickDraw.drawsNext", { name: drawer.name })}
      helpHidden={drawing}
      tones={tones}
      dockColour={tones.dock}
      from={fallen && phase === "timeUp" ? { x: broken.x, y: broken.y } : fallen && phase === "found" ? { x: onWall.sheet.x, y: onWall.sheet.y + 20 } : null}
      dockKey={`${turn}-${t.phase}-${seen ? "seen" : ""}`}
      spoken={spoken}
      dock={
        drawing && board.aside ? null : (
          <>
            {buttons}
            {frame.wide ? null : <DockLine>{line}</DockLine>}
          </>
        )
      }
      front={panel}
    >
      {phase === "ready" ? (
        <Ready
          key={turn}
          scene={scene}
          layout={ready}
          person={drawer}
          page={look.open ? { top: g.t("games.quickDraw.word"), word } : null}
          swap={state.swapsLeft > 0 ? { label: g.t("games.quickDraw.swap"), onPress: act(() => dispatch({ type: "swapWord" }), 400) } : null}
          label={g.t("games.quickDraw.peek")}
          first={firstTurn}
          press={look.press}
        />
      ) : null}
      {drawing ? (
        <Board
          key={`${turn}-board`}
          scene={scene}
          layout={board}
          person={drawer}
          transport={transport}
          picture={picture}
          colour={colour}
          enabled={!asking && !covered}
          label={g.t("games.quickDraw.canvas")}
          count={count}
          seconds={state.timeLimitMs / 1000}
          countLabel={g.t("shell.timerLabel")}
          from={state.elapsedMs < GO ? ready : null}
        />
      ) : null}
      {phase === "found" ? <Found key={step} scene={scene} board={board} layout={onWall} picture={picture} drawer={drawer} winner={winner} was={was} title={found} points={points} /> : null}
      {phase === "timeUp" ? <Broken key={step} scene={scene} board={board} layout={broken} picture={picture} drawer={drawer} was={was} /> : null}
      {phase === "timeUp" && only ? <SlipSpot key={`${step}-slip`} scene={scene} payers={payers} seats={seats.length} at={BROKEN.slip} left={broken.slip.left} width={broken.slip.width} bottom={broken.slip.bottom} maxHeight={broken.slip.maxHeight} alone /> : null}
    </Stage>
  );
}
