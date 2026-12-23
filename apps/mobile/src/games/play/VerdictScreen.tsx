import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createVerdict, mathRandom, verdictReducer, voterCount, type PenaltyLine, type VerdictAction, type VerdictState } from "@crew/games";
import { haptic } from "@/motion/haptics";
import { ThemeProvider } from "@/theme";
import { useEngine, useGameUi, useWastedIds } from "../hooks";
import { useGameT } from "../i18n";
import { personTones, TABLE } from "../scene/colours";
import { DockLine, DockLink } from "../scene/Dock";
import { LEAVE } from "../scene/leave";
import { MainRow } from "../scene/MainRow";
import { LastScene } from "../scene/SceneEnd";
import { SceneTimer } from "../scene/SceneTimer";
import { SlipSpot } from "../scene/SlipSpot";
import { Stage } from "../scene/Stage";
import { Swipeable } from "../scene/Swipeable";
import { useEvent } from "../scene/useEvent";
import { useLagged } from "../scene/useLagged";
import { useScene } from "../scene/useScene";
import { useTimers } from "../scene/useTimers";
import { Court, type Outcome } from "../scene/verdict/Court";
import { verdictLayout } from "../scene/verdict/layout";
import { BLOW, HIT } from "../scene/verdict/steps";
import { IRON_ON_SHELF } from "../scene/verdict/VerdictArt";
import { lastSeen, useSeenCard } from "../seenCards";
import { toEnginePlayer, type TablePlayer } from "../store";
import { topOf, type GameEndInput } from "../ui/gameEnd";
import { GameShell, type ShellActions } from "../ui/GameShell";
import { usePayers } from "../ui/penalties";
import { ids, useTable, type GameScreenProps } from "./common";

export function VerdictScreen({ session, content, onAgain }: GameScreenProps) {
  const ui = useGameUi();
  const table = useTable(session);
  const [state, dispatch] = useEngine(
    () => createVerdict({ players: session.players.map(toEnginePlayer), level: session.level, content: content.verdict, rng: mathRandom, seen: lastSeen }),
    verdictReducer,
  );
  useSeenCard(state.card?.value, session.startedAt);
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
          <VerdictScene
            shell={shell}
            state={state}
            dispatch={dispatch}
            players={table.all}
            wasted={wasted}
            forfeits={content.forfeits}
            seconds={session.timerSeconds}
            hold={hold}
            endInput={{ session, players: table.all, activeIds, ledger: state.ledger, endReason: state.endReason, record: topOf(state.verdicts, "records.verdict") }}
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
  state: VerdictState;
  dispatch: (action: VerdictAction) => void;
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

/** Who the gavel is for. */
function outcomeOf({ phase, pair, lastPenalties }: VerdictState): Outcome | null {
  if (phase !== "result" || !pair) return null;
  if (lastPenalties.length === 0) return "none";
  return lastPenalties.length > 1 ? "tie" : lastPenalties[0]!.playerId === pair[0] ? 0 : 1;
}

function VerdictScene({ shell, state, dispatch, players, wasted, forfeits, seconds, hold, endInput, onAgain, drunk }: SceneProps) {
  const g = useGameT();
  const scene = useScene(drunk);
  const { frame, calm, lock, act } = scene;
  const { after } = useTimers<"hit" | "paper">();
  const [covered, setCovered] = useState(false);
  hold.current = (held) => {
    setCovered(held);
    if (!held) lock.lock(400);
  };
  const { card, pair, votes, deck } = state;

  const [longest] = useState(() => [state.card, ...state.deck].reduce((most, c) => (c && c.value.length > most.length ? c.value : most), ""));
  const layout = useMemo(() => verdictLayout(frame, longest, state.players.length - 2, drunk), [frame, longest, state.players.length, drunk]);

  const outcome = outcomeOf(state);
  const struck = outcome !== null;
  useLayoutEffect(() => {
    if (!struck) return;
    if (outcome !== "none") after("hit", calm ? 0 : HIT, haptic.heavy);
    if (outcome !== "none") after("paper", calm ? 0 : BLOW.slip + 100, haptic.error);
  }, [struck]);
  const payers = usePayers(struck ? state.lastPenalties : NO_LINES, players, wasted, forfeits);
  const told = useLagged(state, struck && !calm ? BLOW.dock : 0);

  const left = pair ? voterCount(state) - votes[0] - votes[1] : 0;
  const [refused, setRefused] = useState<{ side: 0 | 1; n: number }>({ side: 0, n: 0 });
  const vote = useEvent((side: 0 | 1, delta: 1 | -1) => {
    if (lock.isLocked() || state.phase !== "vote") return;
    if (delta > 0 && left <= 0) {
      haptic.error();
      setRefused(({ n }) => ({ side, n: n + 1 }));
      return;
    }
    (delta > 0 && left === 1 ? haptic.confirmed : haptic.select)();
    dispatch({ type: "vote", side, delta });
  });
  const cardId = card?.id ?? "";
  const seat = pair?.join() ?? "";
  // One of the two left: another pair for the same question.
  const round = `${cardId}-${seat}`;
  const opening = useRef(round);
  useEffect(() => setRefused({ side: 0, n: 0 }), [round]);

  if (state.phase === "end" || !card || !pair) return <LastScene scene={scene} shell={shell} gameId="verdict" input={endInput} object={IRON_ON_SHELF} record={{ tally: state.verdicts, key: "records.verdict" }} onAgain={onAgain} />;

  const person = (id: string) => ({ id, name: players.find((p) => p.id === id)?.name ?? "" });
  const two = [person(pair[0]), person(pair[1])] as const;
  const prompt = g.t("games.verdict.prompt");
  const words = outcome === "none" ? g.t("games.verdict.noVotes") : outcome === "tie" ? g.t("games.verdict.tie") : g.t("games.verdict.shout");
  const lost = outcome === 0 || outcome === 1 ? two[outcome] : null;

  const t = told.phase === "end" ? state : told;
  const asking = t.phase === "vote";
  const goOn = () => dispatch({ type: state.phase === "vote" ? "close" : "next" });
  const press = act(goOn, struck ? undefined : BLOW.lock);
  return (
    <Stage
      scene={scene}
      shell={shell}
      gameId="verdict"
      status={struck ? null : g.plural("games.verdict.votesLeft", left)}
      tones={{ wall: TABLE.deep }}
      dockColour={lost ? personTones(lost.id).dock : TABLE.dock}
      dockKey={asking ? `${cardId}-${left > 0 ? "vote" : "ready"}` : `${cardId}-paid`}
      spoken={struck ? (lost ? g.t("games.verdict.guilty", { name: lost.name }) : words) : `${two[0].name}, ${two[1].name}. ${prompt} ${card.value}`}
      dock={
        <>
          <MainRow
            scene={scene}
            label={asking ? g.t("games.verdict.close") : t.deck.length === 0 ? g.t("end.title") : g.t("games.verdict.next")}
            step={`${cardId}-${asking ? "close" : "next"}`}
            waiting={t !== state && struck}
            onPress={press}
            payer={!asking && payers.length === 1 ? payers[0] : undefined}
          />
          {frame.wide ? null : (
            <DockLine>
              <DockLink label={g.t("shell.players")} onPress={shell.showPlayers} />
            </DockLine>
          )}
        </>
      }
      front={<SceneTimer frame={frame} seconds={struck ? 0 : seconds} roundKey={round} paused={covered} />}
    >
      <Swipeable cardKey={round} order={1_000 - deck.length} width={frame.width} height={frame.height} enabled={struck && !drunk && !lock.locked} calm={calm} stays={deck.length === 0} onSwipe={press} exiting={LEAVE.hold}>
        <Court
          scene={scene}
          layout={layout}
          pair={two}
          votes={votes}
          left={left}
          prompt={prompt}
          question={card.value}
          outcome={outcome}
          words={words}
          first={opening.current === round}
          refused={refused}
          onVote={(side) => vote(side, 1)}
          onTakeBack={(side) => vote(side, -1)}
          voteLabel={(side) => `${two[side].name}, ${g.plural("games.verdict.votes", votes[side])}`}
          takeBackLabel={(side) => g.t("games.verdict.removeVote", { name: two[side].name })}
        />
      </Swipeable>
      {struck && payers.length > 0 ? <SlipSpot key={cardId} scene={scene} payers={payers} seats={state.players.length} at={BLOW.slip} left={layout.slip.left} width={layout.slip.width} bottom={layout.slip.bottom} maxHeight={layout.slip.maxHeight} alone /> : null}
    </Stage>
  );
}
