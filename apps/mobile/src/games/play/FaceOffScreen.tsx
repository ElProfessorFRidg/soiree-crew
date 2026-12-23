import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { createFaceOff, faceOffReducer, handValue, mathRandom, type FaceOffState, type PenaltyLine, type PlayingCard } from "@crew/games";
import { haptic } from "@/motion/haptics";
import { ThemeProvider } from "@/theme";
import { useEngine, useGameUi, useWastedIds } from "../hooks";
import { useGameT } from "../i18n";
import { DANGER, paint, personTones } from "../scene/colours";
import { DockLine, DockLink } from "../scene/Dock";
import { Duel, Half } from "../scene/faceoff/Duel";
import { FIST_ON_SHELF, Floor } from "../scene/faceoff/FistArt";
import { faceLayout } from "../scene/faceoff/layout";
import { beaten, BLOW, faceAfter, HIT, RISE, showsTotal, type FaceStep } from "../scene/faceoff/steps";
import { MainRow } from "../scene/MainRow";
import { LastScene } from "../scene/SceneEnd";
import { SlipSpot } from "../scene/SlipSpot";
import { Stage } from "../scene/Stage";
import { useLagged } from "../scene/useLagged";
import { useScene } from "../scene/useScene";
import { useTimers } from "../scene/useTimers";
import { toEnginePlayer, type TablePlayer } from "../store";
import { topOf, type GameEndInput } from "../ui/gameEnd";
import { GameShell, type ShellActions } from "../ui/GameShell";
import { usePayers } from "../ui/penalties";
import { cardName, rankLabel } from "../ui/PlayingCardFace";
import { ids, useTable, type GameScreenProps } from "./common";

export function FaceOffScreen({ session, content, onAgain }: GameScreenProps) {
  const ui = useGameUi();
  const table = useTable(session);
  const [state, dispatch] = useEngine(() => createFaceOff({ players: session.players.map(toEnginePlayer), level: session.level, rng: mathRandom }), faceOffReducer);
  const wasted = useWastedIds(table.all);
  const activeIds = ids(state.players);
  // A duel: whoever watches is not on the list of who pays.
  const two = useMemo(() => table.all.filter((p) => state.roster.some((r) => r.id === p.id)), [table.all, state.roster]);
  return (
    <GameShell
      gameId={session.gameId}
      players={two}
      activeIds={activeIds}
      ledger={state.ledger}
      over={state.phase === "end"}
      onRemovePlayer={(id) => dispatch({ type: "removePlayer", playerId: id })}
      onStop={() => dispatch({ type: "stop" })}
      scene={(shell) => (
        <ThemeProvider force="dark">
          <FaceScene
            shell={shell}
            state={state}
            dispatch={dispatch}
            players={two}
            wasted={wasted}
            forfeits={content.forfeits}
            endInput={{ session, players: two, activeIds, ledger: state.ledger, endReason: state.endReason, record: topOf(state.roundsLost, "records.faceOff") }}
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
  state: FaceOffState;
  dispatch: (action: Parameters<typeof faceOffReducer>[1]) => void;
  players: readonly TablePlayer[];
  wasted: ReadonlySet<string>;
  forfeits: GameScreenProps["content"]["forfeits"];
  endInput: GameEndInput;
  onAgain: GameScreenProps["onAgain"];
  drunk: boolean;
}

const NO_LINES: readonly PenaltyLine[] = [];
const NOBODY = { id: "", name: "" };

function FaceScene({ shell, state, dispatch, players, wasted, forfeits, endInput, onAgain, drunk }: SceneProps) {
  const g = useGameT();
  const scene = useScene(drunk);
  const { frame, calm, lock, act } = scene;
  const layout = useMemo(() => faceLayout(frame), [frame]);
  const { after, cancel } = useTimers<"hit" | "paper">();

  // The engine is ahead: `step` is what it knows, `shown` what the drawing has reached, `told` what the buttons say.
  const [step, setStep] = useState<FaceStep>(() => ({ state, leg: 0, before: null, lag: 0, dock: 0 }));
  if (step.state !== state) setStep(faceAfter(step, state, calm));
  const shown = useLagged(step, step.lag);
  const told = useLagged(shown, shown.dock);

  const revealed = state.phase === "revealed";
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!revealed) return cancel("hit", "paper");
    lock.lock(BLOW.lock);
    after("hit", calm ? 0 : HIT, haptic.heavy);
    after("paper", calm ? 0 : BLOW.slip + 100, haptic.error);
  }, [revealed]);
  useEffect(() => {
    if (step.leg > 0) lock.lock(RISE.lock);
  }, [step.leg]);

  const seen = shown.state.phase === "revealed" ? shown.state : null;
  const payers = usePayers(seen ? seen.lastPenalties : NO_LINES, players, wasted, forfeits);
  const letter = useCallback((card: PlayingCard) => rankLabel(card.rank, g), [g]);
  const total = useCallback((hand: readonly PlayingCard[]) => (showsTotal(hand) ? g.t("games.faceOff.total", { total: handValue(hand) }) : null), [g]);

  const [top = NOBODY, bottom = NOBODY] = state.players;
  const down = revealed ? beaten(state.result, top.id) : null;
  const fell = beaten(seen?.result ?? null, top.id);
  const tie = fell[0] && fell[1];
  const loser = state.result?.loserId === top.id ? top : bottom;
  const words = state.result?.loserId || !state.result ? g.t("games.faceOff.loses", { name: loser.name }) : g.t("games.faceOff.tie");
  // While the next hands come up, the half that goes still says what it said.
  const [said, setSaid] = useState(words);
  if (revealed && said !== words) setSaid(words);

  if (state.phase === "end") return <LastScene scene={scene} shell={shell} gameId="faceOff" input={endInput} object={FIST_ON_SHELF} record={{ tally: state.roundsLost, key: "records.faceOff" }} onAgain={onAgain} />;

  const tones = [personTones(top.id), personTones(bottom.id)] as const;
  const same = tones[0].band === tones[1].band;
  const ground = (side: 0 | 1) => (fell[side] && !tie ? DANGER.wall : same && side === 1 ? tones[1].deep : tones[side].wall);
  const dock = !tie && (fell[0] || fell[1]) ? DANGER.dock : tones[1].dock;

  // --- the dock
  const t = told.state;
  const asking = t.phase !== "revealed";
  const last = t.round >= t.rounds;
  const nameOf = (hand: readonly PlayingCard[]) => hand.map((card) => cardName(card, g, (rank, suit) => g.t("games.tollRoad.card", { rank, suit }))).join(", ");
  const spoken = revealed ? `${top.name}: ${nameOf(state.hands[0])}. ${bottom.name}: ${nameOf(state.hands[1])}. ${words}` : `${top.name}, ${bottom.name}.`;
  return (
    <Stage
      scene={scene}
      shell={shell}
      gameId="faceOff"
      status={g.t("shell.round", { round: state.round, rounds: state.rounds })}
      tones={{ wall: ground(0) }}
      snap
      dockColour={dock}
      dockKey={asking ? `flip-${told.leg}` : `paid-${told.leg}`}
      spoken={spoken}
      dock={
        <>
          <MainRow
            scene={scene}
            label={asking ? g.t("games.faceOff.flip") : last ? g.t("end.title") : g.t("games.faceOff.nextRound")}
            step={`${asking ? "flip" : "next"}-${told.leg}`}
            waiting={asking === revealed}
            onPress={act(() => {
              if (state.phase === "hidden") haptic.select();
              dispatch({ type: state.phase === "hidden" ? "reveal" : "next" });
            })}
            payer={!asking && payers.length === 1 ? payers[0] : undefined}
          />
          {frame.wide ? null : (
            <DockLine>
              <DockLink label={g.t("shell.players")} onPress={shell.showPlayers} />
            </DockLine>
          )}
        </>
      }
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        <Floor width={frame.width} height={frame.height} x={layout.middle.x} y={layout.middle.y} across={layout.across} first={ground(0)} second={ground(1)} />
        {/* Held upright the arm of the player opposite comes out from under the header: nothing is drawn behind its words. */}
        <View style={layout.across ? StyleSheet.absoluteFill : [styles.under, { top: frame.head }]}>
          <View style={{ position: "absolute", left: 0, top: layout.across ? 0 : -frame.head, width: frame.width, height: frame.height }}>
            <Duel key={step.leg} scene={scene} layout={layout} players={[top, bottom]} hands={state.hands} before={step.before} letter={letter} total={total} down={down} words={revealed ? words : said} />
          </View>
        </View>
        {layout.across ? null : <View style={[styles.lip, { top: frame.head }]} />}
      </View>
      {seen
        ? ([0, 1] as const).map((side) => {
            const paid = payers.filter((p) => p.player.id === (side ? bottom : top).id);
            return paid.length > 0 ? (
              <Half key={`${side}-${shown.leg}`} layout={layout} side={side} front>
                <SlipSpot scene={scene} payers={paid} seats={2} at={BLOW.slip - HIT} {...layout.slip} alone={!tie} />
              </Half>
            ) : null;
          })
        : null}
    </Stage>
  );
}

const styles = StyleSheet.create({
  under: { position: "absolute", left: 0, right: 0, bottom: 0, overflow: "hidden" },
  lip: { position: "absolute", left: 0, right: 0, height: 4, backgroundColor: paint.ink },
});
