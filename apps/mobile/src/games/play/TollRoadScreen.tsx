import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { CHECKPOINTS, createTollRoad, isCustoms, mathRandom, tollRoadReducer, type PenaltyLine, type PlayingCard, type TollGuess, type TollRoadState } from "@crew/games";
import { haptic } from "@/motion/haptics";
import { ThemeProvider } from "@/theme";
import { useEngine, useGameUi, useWastedIds } from "../hooks";
import { useGameT } from "../i18n";
import { DANGER, personTones } from "../scene/colours";
import { DockLine, DockLink, DockRow, SinkButton, ThenLine } from "../scene/Dock";
import { DOCK_WIDTH } from "../scene/frame";
import { MainRow } from "../scene/MainRow";
import { LastScene } from "../scene/SceneEnd";
import { SlipSpot } from "../scene/SlipSpot";
import { Stage } from "../scene/Stage";
import { tollLayout } from "../scene/toll/layout";
import { Road } from "../scene/toll/Road";
import { AWAY, COME, driverAfter, lampsOf, PASS, SMASH, tollAfter, verdictOf, type TollStep } from "../scene/toll/steps";
import { CAR_ON_SHELF } from "../scene/toll/TollArt";
import { useLagged } from "../scene/useLagged";
import { useScene } from "../scene/useScene";
import { useTimers } from "../scene/useTimers";
import { toEnginePlayer, type TablePlayer } from "../store";
import { topOf, type GameEndInput } from "../ui/gameEnd";
import { GameShell, type ShellActions } from "../ui/GameShell";
import { usePayers } from "../ui/penalties";
import { cardName, rankLabel } from "../ui/PlayingCardFace";
import { ids, useTable, type GameScreenProps } from "./common";

export function TollRoadScreen({ session, content, onAgain }: GameScreenProps) {
  const ui = useGameUi();
  const table = useTable(session);
  const [state, dispatch] = useEngine(() => createTollRoad({ players: session.players.map(toEnginePlayer), level: session.level, rng: mathRandom }), tollRoadReducer);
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
          <TollScene
            shell={shell}
            state={state}
            dispatch={dispatch}
            players={table.all}
            wasted={wasted}
            forfeits={content.forfeits}
            hold={hold}
            endInput={{ session, players: table.all, activeIds, ledger: state.ledger, endReason: state.endReason, record: topOf(state.misses, "records.tollRoad") }}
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
  state: TollRoadState;
  dispatch: (action: Parameters<typeof tollRoadReducer>[1]) => void;
  players: readonly TablePlayer[];
  wasted: ReadonlySet<string>;
  forfeits: GameScreenProps["content"]["forfeits"];
  hold: React.RefObject<(held: boolean) => void>;
  endInput: GameEndInput;
  onAgain: GameScreenProps["onAgain"];
  drunk: boolean;
}

const NO_LINES: readonly PenaltyLine[] = [];
const NOBODY = { id: "", name: "" };

function TollScene({ shell, state, dispatch, players, wasted, forfeits, hold, endInput, onAgain, drunk }: SceneProps) {
  const g = useGameT();
  const scene = useScene(drunk);
  const { frame, calm, lock, act } = scene;
  const layout = useMemo(() => tollLayout(frame), [frame]);
  const { after, cancel } = useTimers<"next" | "hit" | "paper">();

  // The engine is ahead: `step` is what it knows, `shown` what the drawing has reached, `told` what the buttons say.
  const [step, setStep] = useState<TollStep>(() => ({ state, leg: 0, came: "start", before: null, lag: 0, dock: 0 }));
  if (step.state !== state) setStep(tollAfter(step, state, calm));
  const shown = useLagged(step, step.lag);
  const told = useLagged(shown, shown.dock);

  const result = state.phase === "result" ? state.lastResult : null;
  const verdict = result ? verdictOf(result) : null;
  const goOn = () => after("next", calm ? PASS.calm : PASS.hold, () => dispatch({ type: "next" }));
  useLayoutEffect(() => {
    if (!verdict) return cancel("next", "hit", "paper");
    // Through: nobody has to say so, the next gate comes by itself.
    if (verdict === "hit") {
      lock.lock((calm ? PASS.calm : PASS.hold) + COME.lock);
      after("hit", calm ? 0 : PASS.word, haptic.confirmed);
      goOn();
      return;
    }
    lock.lock(verdict === "miss" ? SMASH.lock : AWAY.lock);
    if (verdict === "miss") after("hit", calm ? 0 : SMASH.hit, haptic.heavy);
    else after("hit", calm ? 0 : AWAY.word, haptic.confirmed);
    if (state.lastPenalties.length > 0) after("paper", calm ? 0 : SMASH.slip + 100, haptic.error);
  }, [result]);
  hold.current = (held) => {
    if (held) cancel("next");
    else {
      lock.lock(400);
      if (verdict === "hit") goOn();
    }
  };
  useEffect(() => {
    if (step.leg > 0) lock.lock(COME.lock);
  }, [step.leg]);

  const seen = shown.state.phase === "result" ? shown.state.lastResult : null;
  const payers = usePayers(seen ? shown.state.lastPenalties : NO_LINES, players, wasted, forfeits);
  const letter = useCallback((card: PlayingCard) => rankLabel(card.rank, g), [g]);

  if (state.phase === "end") return <LastScene scene={scene} shell={shell} gameId="tollRoad" input={endInput} object={CAR_ON_SHELF} record={{ tally: state.misses, key: "records.tollRoad" }} onAgain={onAgain} />;

  const driver = state.order.players[state.order.turn] ?? NOBODY;
  const checkpoint = result?.checkpoint ?? state.checkpoint;
  const known = result?.from ?? state.current;
  const nameOf = (card: PlayingCard) => cardName(card, g, (rank, suit) => g.t("games.tollRoad.card", { rank, suit }));
  const booth = isCustoms(checkpoint) ? g.t("games.tollRoad.customs") : g.t("games.tollRoad.booth", { number: checkpoint + 1 });
  const question = g.t(isCustoms(checkpoint) ? "games.tollRoad.promptCustoms" : "games.tollRoad.promptRoad");
  const shout = !result
    ? { main: "", under: null }
    : verdict === "road" || verdict === "barrier"
      ? { main: g.t(verdict === "road" ? "games.tollRoad.arrived" : "games.tollRoad.barrier", { name: driver.name }), under: null }
      : verdict === "hit"
        ? { main: g.t("games.tollRoad.hit"), under: null }
        : // People argue about a tie: it says so. From the first gate there is nowhere to go back to.
          { main: g.t(!isCustoms(checkpoint) && result.drawn.rank === result.from.rank ? "games.tollRoad.tie" : "games.tollRoad.miss"), under: checkpoint > 0 ? g.t("games.tollRoad.back") : null };

  const missed = seen !== null && verdictOf(seen) === "miss";
  const tones = personTones(driver.id);
  const ground = missed ? DANGER : tones;

  // --- the dock
  const t = told.state;
  const last = t.phase === "result" ? t.lastResult : null;
  const asking = !last || verdictOf(last) === "hit";
  const next = driverAfter(t);
  const at = last?.checkpoint ?? t.checkpoint;
  const dockKey = asking ? `ask-${driver.id}-${isCustoms(at)}` : `paid-${told.leg}`;
  const room = (Math.min(frame.width, DOCK_WIDTH) - 32 - 12) / 2 - 26;
  const choice = (guess: TollGuess, label: string, look: Pick<React.ComponentProps<typeof SinkButton>, "kind" | "arrow">) => (
    <SinkButton
      {...look}
      label={label}
      height={frame.button}
      room={room}
      big={drunk}
      held={lock.locked || result !== null}
      // The one that was chosen stays lit until the next gate.
      waiting={result !== null && result.guess !== guess}
      step={String(step.leg)}
      onPress={act(() => dispatch({ type: "guess", guess }))}
    />
  );
  return (
    <Stage
      scene={scene}
      shell={shell}
      gameId="tollRoad"
      status={null}
      tones={ground}
      from={missed ? { x: layout.far.x, y: layout.ground - layout.lifted - 100 * layout.k } : null}
      dockColour={ground.dock}
      dockKey={dockKey}
      spoken={result ? `${nameOf(result.drawn)}. ${shout.main} ${shout.under ?? ""}` : `${driver.name}. ${booth}. ${nameOf(known)}. ${question}`}
      dock={
        <>
          {asking ? (
            <DockRow>
              {isCustoms(at) ? (
                <>
                  {choice("red", g.t("games.tollRoad.red"), { kind: "red" })}
                  {choice("black", g.t("games.tollRoad.black"), { kind: "black" })}
                </>
              ) : (
                <>
                  {choice("higher", g.t("games.tollRoad.higher"), { arrow: "up" })}
                  {choice("lower", g.t("games.tollRoad.lower"), { arrow: "down" })}
                </>
              )}
            </DockRow>
          ) : (
            <MainRow
              scene={scene}
              label={last?.arrived ? (next ? g.t("shell.to", { name: next.name }) : g.t("end.title")) : g.t("games.tollRoad.next")}
              step={dockKey}
              onPress={act(() => dispatch({ type: "next" }))}
              payer={payers[0]}
            />
          )}
          {frame.wide ? null : (
            <DockLine>
              {asking && next ? <ThenLine template={g.t("shell.then")} personId={next.id} name={next.name} onPress={shell.showPlayers} hint={g.t("shell.showPlayers")} /> : <DockLink label={g.t("shell.players")} onPress={shell.showPlayers} />}
            </DockLine>
          )}
        </>
      }
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        <Road
          key={step.leg}
          scene={scene}
          layout={layout}
          driver={driver}
          plate={g.plural("shell.penalties", (state.ledger[driver.id] ?? 0) - (result?.sips ?? 0))}
          checkpoint={checkpoint}
          known={known}
          letter={letter}
          came={step.came}
          before={step.before}
          result={result}
          danger={missed}
          lamps={lampsOf(shown.leg === step.leg ? shown.state : state, CHECKPOINTS).join()}
          question={question}
          shout={shout}
          names={{ customs: g.t("games.tollRoad.customs"), booth: (number) => g.t("games.tollRoad.booth", { number }) }}
        />
      </View>
      {seen && payers.length > 0 ? <SlipSpot key={`slip-${shown.leg}`} scene={scene} payers={payers} seats={state.order.players.length} at={SMASH.slip - (missed ? SMASH.hit : PASS.tick)} {...layout.slip} alone /> : null}
    </Stage>
  );
}
