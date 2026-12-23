import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { alivePlayers, cardFor, createHiddenWord, dealtPlayers, hiddenWordReducer, isLastReveal, mathRandom, revealPlayer, type HiddenWordAction, type HiddenWordState, type PenaltyLine, type Random } from "@crew/games";
import { haptic } from "@/motion/haptics";
import { ThemeProvider } from "@/theme";
import { useEngine, useGameUi, useWastedIds } from "../hooks";
import { useGameT } from "../i18n";
import { DANGER, personTones, TABLE } from "../scene/colours";
import { paperHeight } from "../scene/crash/layout";
import { DockLine, DockLink, DockRow, DockSay, ThenLine } from "../scene/Dock";
import { MainRow } from "../scene/MainRow";
import { HELMET_ON_SHELF } from "../scene/moles/MoleArt";
import { Dig, Garden, LookHelmet, Talk } from "../scene/moles/Moles";
import { digLayout, gardenLayout, lookLayout as helmetLayout, talkLayout } from "../scene/moles/layout";
import { DIG } from "../scene/moles/steps";
import { SAFE_ON_SHELF } from "../scene/safe/SafeArt";
import { Dial, LookSafe, Payoff, Wall, type Person, type SecretCard } from "../scene/safe/Safes";
import { dialLayout, lookLayout as safeLayout, resultLayout, wallLayout } from "../scene/safe/layout";
import { CAUGHT, MISSED, TOLD } from "../scene/safe/steps";
import { theSame } from "../scene/same";
import { LastScene } from "../scene/SceneEnd";
import { SceneTimer } from "../scene/SceneTimer";
import { useLook } from "../scene/secret/useLook";
import { sentence } from "../scene/sentence";
import { SlipSpot } from "../scene/SlipSpot";
import { Stage } from "../scene/Stage";
import { useEvent } from "../scene/useEvent";
import { useLagged } from "../scene/useLagged";
import { useScene } from "../scene/useScene";
import { useTimers } from "../scene/useTimers";
import { lastSeen, useSeenCard } from "../seenCards";
import { toEnginePlayer, type TablePlayer } from "../store";
import type { GameEndInput } from "../ui/gameEnd";
import { GameShell, type ShellActions } from "../ui/GameShell";
import { usePayers } from "../ui/penalties";
import { ids, useTable, type GameScreenProps } from "./common";

/** Odd One Out (O-61) and Moles (O-62): one phone that goes round, two rule sets in the engine, two worlds on the screen. */
export function HiddenWordScreen({ session, content, onAgain }: GameScreenProps) {
  const ui = useGameUi();
  const table = useTable(session);
  const mode = session.gameId === "doubleAgent" ? "doubleAgent" : "impostor";
  const [state, dispatch] = useEngine(
    () => createHiddenWord({ mode, players: session.players.map(toEnginePlayer), level: session.level, content: content.wordPairs, rng: mathRandom, seen: lastSeen }),
    (s: HiddenWordState, a: HiddenWordAction, rng: Random) => hiddenWordReducer(s, a, rng, content.wordPairs),
  );
  useSeenCard(state.pair, session.startedAt);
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
          <SecretScene
            shell={shell}
            state={state}
            dispatch={dispatch}
            players={table.all}
            wasted={wasted}
            forfeits={content.forfeits}
            seconds={session.timerSeconds}
            hold={hold}
            endInput={{ session, players: table.all, activeIds, ledger: state.ledger, endReason: state.endReason, record: null }}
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
  state: HiddenWordState;
  dispatch: (action: HiddenWordAction) => void;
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

function SecretScene({ shell, state, dispatch, players, wasted, forfeits, seconds, hold, endInput, onAgain, drunk }: SceneProps) {
  const g = useGameT();
  const scene = useScene(drunk);
  const { frame, calm, lock, act } = scene;
  const { after } = useTimers<"first" | "second" | "paper">();
  const [covered, setCovered] = useState(false);
  const { mode, phase, round, roles, lastAccused, eliminated } = state;
  const moles = mode === "doubleAgent";

  // --- whose secret is on the screen
  const holder = revealPlayer(state);
  const turn = `${round}-${holder?.id ?? ""}`;
  const look = useLook({ who: turn, enabled: phase === "reveal" && !covered, taps: drunk, isLocked: lock.isLocked, onSeen: () => dispatch({ type: "peek" }) });
  hold.current = (held) => {
    setCovered(held);
    if (held) look.shut();
    else lock.lock(400);
  };
  const card = ((): SecretCard | null => {
    if (!look.open || !holder) return null;
    const { word, hint } = cardFor(state, holder.id);
    const top = g.t("games.hiddenWord.yourWord");
    if (moles) return { top, word: word ?? "" };
    if (word) return { top, word, foot: g.t("games.impostor.giveClue") };
    return { top: g.t("games.impostor.youAre"), word: g.t("games.impostor.intruder"), foot: hint ? g.t("games.hiddenWord.category", { category: hint }) : g.t("games.impostor.blendIn") };
  })();
  const firstTurn = useRef(turn).current === turn;

  // --- everybody, always in the order of the table
  const nameOf = (id: string | undefined) => players.find((p) => p.id === id)?.name ?? "";
  const personOf = (id: string | undefined): Person => ({ id: id ?? "", name: nameOf(id) });
  const dealt = dealtPlayers(state);
  const seats = useMemo(() => dealt.map((p) => personOf(p.id)), [dealt.map((p) => p.id).join(), players]);
  const names = useMemo(() => seats.map((p) => p.name), [seats]);
  const hiddenIds = players.filter((p) => roles[p.id] === "impostor" || roles[p.id] === "agent").map((p) => p.id);

  // --- the accusation
  const judged = phase !== "reveal" && phase !== "vote" && phase !== "end" && lastAccused !== null;
  const hit = lastAccused !== null && lastAccused.role !== "crew";
  const ended = phase === "roundEnd";
  const blowKey = judged ? `${round}-${eliminated.length}-${lastAccused.playerId}` : "";
  const lines = useMemo(() => {
    const seat = (id: string) => players.findIndex((p) => p.id === id);
    return [...state.lastPenalties].sort((a, b) => seat(a.playerId) - seat(b.playerId));
  }, [state.lastPenalties, players]);
  const payers = usePayers(judged && phase !== "lastGuess" ? lines : NO_LINES, players, wasted, forfeits);
  const most = frame.wide ? 0 : frame.room * 0.5;
  // The last question takes the room of a slip with one name, so that the safe does not move under the answer.
  const guessed = paperHeight(Math.max(1, payers.length), theSame(payers).same.length, drunk, most);
  const one = payers.length <= 1;
  const paper = frame.wide ? 0 : one ? (drunk ? 116 : frame.low ? 86 : 100) : guessed;
  const blow = hit ? CAUGHT : MISSED;
  // Told seconds after the accusation, or with it.
  const wasAsked = useRef("");
  if (phase === "lastGuess") wasAsked.current = blowKey;
  const answered = ended && blowKey !== "" && wasAsked.current === blowKey;
  const times = moles ? DIG : answered ? TOLD : blow;
  const step = `${turn}-${phase}-${eliminated.length}`;
  useLayoutEffect(() => {
    if (!judged) return;
    if (!answered) {
      const boom = moles ? DIG.bites : hit ? CAUGHT.free : MISSED.there;
      after("first", calm ? 0 : boom, haptic.heavy);
      if (!calm) after("second", moles ? DIG.out + 200 : boom + 120, haptic.heavy);
    }
    if (payers.length > 0) after("paper", calm ? 0 : times.slip + 100, haptic.error);
  }, [step]);
  // The buttons say what the drawing has reached; the ground turns when the wall comes down.
  const saying = useLagged(state, judged && !calm ? times.dock : 0);
  const fallen = useLagged(step, judged && !answered && !calm ? (moles ? DIG.falls : blow.comes) : 0) === step;

  // --- where everything goes
  const passTo = g.t("games.hiddenWord.passTo", { name: holder?.name ? nameOf(holder.id) : "" });
  const talk = g.t("games.hiddenWord.discuss");
  const big = Math.max(1, frame.scale);
  const places = useMemo(
    () => ({ safe: safeLayout(frame), helmet: helmetLayout(frame), dial: dialLayout(frame), carrot: talkLayout(frame, seconds > 0), wall: wallLayout(frame, names), garden: gardenLayout(frame, names) }),
    [frame, names, seconds > 0],
  );
  const result = useMemo(() => resultLayout(frame, paper), [frame, paper]);
  const dig = useMemo(() => digLayout(frame, paper, ended), [frame, paper, ended]);
  const lookBox = moles ? places.helmet.words : places.safe.title;
  const lookWords = useMemo(() => sentence(passTo, "title", lookBox.width, lookBox.height, 29 * big, 18), [passTo, lookBox, big]);
  const talkBox = moles ? places.carrot.words : places.dial.words;
  const talkWords = useMemo(() => sentence(talk, "title", talkBox.width, talkBox.height, 27 * big, 17), [talk, talkBox, big]);

  const accuse = useEvent((playerId: string) => {
    const caught = roles[playerId] !== "crew";
    act(() => dispatch({ type: "accuse", playerId }), calm ? undefined : moles ? DIG.lock : (caught ? CAUGHT : MISSED).lock)();
  });

  if (phase === "end") return <LastScene scene={scene} shell={shell} gameId={endInput.session.gameId} input={endInput} object={moles ? HELMET_ON_SHELF : SAFE_ON_SHELF} record={null} onAgain={onAgain} />;

  const [crewWord, otherWord] = state.pair;
  const accused = personOf(lastAccused?.playerId);
  const holderTones = personTones(holder?.id ?? "");
  const winnerTones = state.outcome?.winner === "crew" ? TABLE : DANGER;
  const tones = phase === "reveal" ? holderTones : !judged || !fallen ? TABLE : ended ? winnerTones : personTones(accused.id);
  const wrong = moles ? g.t("games.doubleAgent.innocentOut", { name: accused.name }) : g.t("games.impostor.wrong", { name: accused.name });
  const title = moles
    ? ended
      ? g.t(state.outcome?.winner === "crew" ? "games.doubleAgent.othersWin" : "games.doubleAgent.molesWin")
      : hit
        ? g.t("games.doubleAgent.moleOut", { name: accused.name })
        : wrong
    : ended
      ? g.t(state.outcome?.winner === "crew" ? "games.impostor.crewWins" : "games.impostor.intruderWins")
      : g.t("games.impostor.caught", { name: accused.name });
  const sub = ended && !hit ? wrong : undefined;
  const theWord = g.t("games.hiddenWord.theWord", { word: crewWord });
  const question = g.t("games.impostor.lastGuess", { name: accused.name });

  // --- the dock
  const t = saying.phase === "end" ? state : saying;
  const behind = t !== state && judged;
  const next = ((): Person | null => {
    if (t.phase !== "reveal" || isLastReveal(t)) return null;
    const seated = t.players.slice(t.revealIndex + 1).find((p) => alivePlayers(t).some((a) => a.id === p.id));
    return seated ? personOf(seated.id) : null;
  })();
  const only = payers.length === 1 ? payers[0] : undefined;
  const alone = only && !ended && only.player.id === accused.id ? only : undefined;
  const buttons = (() => {
    const row = { scene, step, waiting: behind };
    if (t.phase === "reveal")
      return t.seen ? (
        <MainRow {...row} label={next ? g.t("games.hiddenWord.hideAndPass", { name: next.name }) : g.t("games.hiddenWord.hideLast")} onPress={act(() => dispatch({ type: "pass" }))} />
      ) : (
        <DockRow>
          <DockSay height={frame.button}>{g.t(drunk ? "games.hiddenWord.tapToSee" : "games.hiddenWord.holdToSee")}</DockSay>
        </DockRow>
      );
    if (t.phase === "discuss") return <MainRow {...row} label={g.t("games.hiddenWord.startVote")} onPress={act(() => dispatch({ type: "startVote" }))} payer={alone} />;
    if (t.phase === "vote")
      return (
        <DockRow>
          <DockSay height={frame.button}>{judged ? " " : g.t("games.hiddenWord.voteHint")}</DockSay>
        </DockRow>
      );
    if (t.phase === "lastGuess")
      return (
        <MainRow
          {...row}
          second={{ label: g.t("games.impostor.guessWrong"), onPress: act(() => dispatch({ type: "guess", correct: false }), TOLD.lock) }}
          label={g.t("games.impostor.guessRight")}
          onPress={act(() => dispatch({ type: "guess", correct: true }), TOLD.lock)}
        />
      );
    return <MainRow {...row} label={g.t("games.hiddenWord.nextRound")} onPress={act(() => dispatch({ type: "nextRound" }))} payer={only} />;
  })();

  const spoken = card
    ? [card.top, card.word, card.foot].filter(Boolean).join(". ")
    : phase === "reveal"
      ? passTo
      : phase === "vote"
        ? g.t("games.hiddenWord.voteHint")
        : judged
          ? [title, sub, phase === "lastGuess" ? question : null, ended ? theWord : null, ended && moles ? g.t("games.doubleAgent.moleWord", { word: otherWord }) : null].filter(Boolean).join(" ")
          : talk;

  const drawing = () => {
    if (phase === "reveal" && holder) {
      const shared = { scene, person: personOf(holder.id), words: lookWords, card, seen: state.seen, first: firstTurn, label: g.t("games.hiddenWord.tapToSee"), press: look.press };
      return moles ? <LookHelmet {...shared} layout={places.helmet} /> : <LookSafe key={turn} {...shared} layout={places.safe} />;
    }
    if (phase === "vote") {
      const shared = { scene, people: seats, held: lock.locked, onPick: accuse };
      return moles ? <Garden {...shared} layout={places.garden} out={eliminated} /> : <Wall {...shared} layout={places.wall} />;
    }
    if (!judged) {
      const shared = { scene, seconds, roundKey: `${round}-0`, paused: covered, words: talkWords, label: g.t("shell.timerLabel") };
      return moles ? <Talk {...shared} layout={places.carrot} /> : <Dial {...shared} layout={places.dial} />;
    }
    if (moles)
      return (
        <Dig
          key={blowKey}
          scene={scene}
          layout={dig}
          garden={places.garden}
          people={seats}
          out={eliminated.filter((id) => id !== accused.id)}
          accused={accused}
          isMole={hit}
          moles={ended ? hiddenIds.slice(0, 2).map(personOf) : null}
          danger={state.outcome?.winner === "agents"}
          title={title}
          sub={sub}
          note={ended ? [theWord, g.t("games.doubleAgent.moleWord", { word: otherWord })] : undefined}
        />
      );
    return <Payoff key={blowKey} scene={scene} layout={result} wall={places.wall} people={seats} accusedId={accused.id} intruder={personOf(hiddenIds[0])} hit={hit} blow={blow} word={crewWord} told={ended} top={g.t("games.impostor.word")} title={title} sub={sub} question={phase === "lastGuess" ? question : undefined} />;
  };

  const slip = moles ? dig.slip : result.slip;
  return (
    <Stage
      scene={scene}
      shell={shell}
      gameId={endInput.session.gameId}
      status={g.t("shell.roundOpen", { round })}
      tones={tones}
      dockColour={tones.dock}
      dockKey={`${turn}-${t.phase}-${t.seen ? "seen" : ""}-${t.eliminated.length}`}
      spoken={spoken}
      dock={
        <>
          {buttons}
          {frame.wide ? null : (
            <DockLine>
              {next && !t.seen ? (
                <ThenLine template={g.t("shell.then")} personId={next.id} name={next.name} onPress={shell.showPlayers} hint={g.t("shell.showPlayers")} />
              ) : (
                <DockLink label={moles && (t.phase === "vote" || t.phase === "discuss") ? g.plural("games.doubleAgent.stillIn", alivePlayers(t).length) : g.t("shell.players")} onPress={shell.showPlayers} />
              )}
            </DockLine>
          )}
        </>
      }
      front={judged && phase === "discuss" ? <SceneTimer frame={frame} seconds={seconds} roundKey={blowKey} paused={covered || t !== state} /> : null}
    >
      {drawing()}
      {judged && payers.length > 0 ? <SlipSpot key={`${blowKey}-${phase}`} scene={scene} payers={payers} seats={state.players.length} at={times.slip} left={slip.left} width={slip.width} bottom={slip.bottom} maxHeight={slip.maxHeight} alone={alone !== undefined} /> : null}
    </Stage>
  );
}
