import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { createPointBlank, fingersLeft, mathRandom, POINT_BLANK_CAP, pointBlankReducer, type PenaltyLine, type PointBlankAction, type PointBlankState } from "@crew/games";
import { haptic } from "@/motion/haptics";
import { ThemeProvider } from "@/theme";
import { useEngine, useGameUi, useOnBackground, useWastedIds } from "../hooks";
import { useGameT } from "../i18n";
import { paint, personTones, TABLE } from "../scene/colours";
import { DockLine, DockLink, DockRow, DockSay, SinkButton, ThenLine } from "../scene/Dock";
import { picture, T } from "../scene/draw";
import { DOCK_WIDTH } from "../scene/frame";
import { LEAVE } from "../scene/leave";
import { MainRow } from "../scene/MainRow";
import { PersonBoard } from "../scene/PersonBoard";
import { HAND_ON_SHELF } from "../scene/point/HandArt";
import { Boards, Giant, Jabs, Now, type Person } from "../scene/point/Hands";
import { handBox, jabsLayout, namesLayout, rowsLayout } from "../scene/point/layout";
import { BEAT, jabTimes, TELL } from "../scene/point/steps";
import { LastScene } from "../scene/SceneEnd";
import { SceneTimer } from "../scene/SceneTimer";
import { SlipSpot } from "../scene/SlipSpot";
import { Stage } from "../scene/Stage";
import { Swipeable } from "../scene/Swipeable";
import { useEvent } from "../scene/useEvent";
import { useLagged } from "../scene/useLagged";
import { useScene } from "../scene/useScene";
import { useTimers } from "../scene/useTimers";
import { lastSeen, useSeenCard } from "../seenCards";
import { toEnginePlayer, type TablePlayer } from "../store";
import { topOf, type GameEndInput } from "../ui/gameEnd";
import { GameShell, type ShellActions } from "../ui/GameShell";
import { usePayers } from "../ui/penalties";
import { ids, useTable, type GameScreenProps } from "./common";

/** There is always a question on the hand: the first one, and another one when its reader leaves. */
const reducer = (state: PointBlankState, action: PointBlankAction): PointBlankState => {
  const next = pointBlankReducer(state, action);
  return next.phase === "idle" ? pointBlankReducer(next, { type: "next" }) : next;
};

export function PointBlankScreen({ session, content, onAgain }: GameScreenProps) {
  const ui = useGameUi();
  const table = useTable(session);
  const [state, dispatch] = useEngine(
    () => pointBlankReducer(createPointBlank({ players: session.players.map(toEnginePlayer), level: session.level, content: content.pointBlank, rng: mathRandom, seen: lastSeen }), { type: "next" }),
    reducer,
  );
  useSeenCard(state.card?.text, session.startedAt);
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
          <PointScene
            shell={shell}
            state={state}
            dispatch={dispatch}
            players={table.all}
            wasted={wasted}
            forfeits={content.forfeits}
            seconds={session.timerSeconds}
            hold={hold}
            endInput={{ session, players: table.all, activeIds, ledger: state.ledger, endReason: state.endReason, record: topOf(state.designations, "records.pointBlank") }}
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
  state: PointBlankState;
  dispatch: (action: PointBlankAction) => void;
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
/** Without a count, a few hands say it as well as one. */
const SOME = 4;

type Picture = "ask" | "now" | "rows" | "result" | "secret" | "reading" | "choice";

function PointScene({ shell, state, dispatch, players, wasted, forfeits, seconds, hold, endInput, onAgain, drunk }: SceneProps) {
  const g = useGameT();
  const scene = useScene(drunk);
  const { frame, calm, lock, act } = scene;
  const { after, cancel } = useTimers<"beat" | "first" | "last" | "paper">();
  const [covered, setCovered] = useState(false);
  hold.current = (held) => {
    setCovered(held);
    if (held) hide();
    else lock.lock(400);
  };
  const { card, phase, fingers, order, deck } = state;
  const cardId = card?.id ?? "";

  // --- 3, 2, 1, then "On pointe !" for one more beat
  const [beat, setBeat] = useState<number | null>(null);
  const [seen, setSeen] = useState(false);
  const [quick, setQuick] = useState<readonly string[]>([]);
  const [refused, setRefused] = useState({ id: "", n: 0 });
  const stopCount = () => {
    cancel("beat");
    setBeat(null);
  };
  useEffect(() => {
    stopCount();
    setSeen(false);
    setQuick([]);
    setRefused({ id: "", n: 0 });
  }, [cardId]);
  useEffect(() => {
    if (phase === "end") stopCount();
  }, [phase === "end"]);
  /** Something covers the game, or the app leaves the screen: no count goes on by itself, and a secret card is a fist again. */
  const hide = () => {
    stopCount();
    setSeen(false);
  };
  useOnBackground(hide);
  const count = useEvent((n: number) => {
    setBeat(n);
    if (n > 0) {
      haptic.holdTick();
      after("beat", BEAT, () => count(n - 1));
      return;
    }
    haptic.heavy();
    dispatch({ type: "startRecording" });
    after("beat", BEAT + 100, () => {
      setBeat(null);
      lock.lock(300);
    });
  });

  // --- who was pointed at the most
  const people: Person[] = order.players.map(({ id }) => ({ id, name: players.find((p) => p.id === id)?.name ?? "" }));
  const personOf = (id: string | null): Person => ({ id: id ?? "", name: players.find((p) => p.id === id)?.name ?? "" });
  const told = card?.secret === true;
  const result = phase === "result";
  const most = Math.max(0, ...Object.values(fingers));
  const winners = result && !told && most > 0 ? people.filter(({ id }) => fingers[id] === most) : [];
  const payers = usePayers(result ? state.lastPenalties : NO_LINES, players, wasted, forfeits);
  const shown = drunk ? SOME : most;
  const jab = useMemo(() => jabsLayout(frame, winners.length, shown, payers.length, drunk), [frame, winners.length, shown, payers.length, drunk]);
  const times = useMemo(() => jabTimes(Math.max(0, ...jab.targets.map((t) => t.slots.length))), [jab]);
  const paid = payers.length > 0;
  const slipAt = told ? TELL.slip : times.slip;
  useLayoutEffect(() => {
    if (!result) return;
    if (winners.length > 0) {
      after("first", calm ? 0 : times.first, haptic.heavy);
      if (!calm && times.last > times.first) after("last", times.last, haptic.heavy);
    }
    if (paid) after("paper", calm ? 0 : slipAt + 100, haptic.error);
  }, [result, cardId]);
  const saying = useLagged(state, result && !calm ? (told ? TELL.dock : winners.length > 0 ? times.dock : 300) : 0);

  const picked = useMemo(() => Object.fromEntries(quick.map((id) => [id, 1])), [quick]);
  const left = fingersLeft(state);
  const add = useEvent((id: string) => {
    if (lock.isLocked() || phase !== "record") return;
    if (drunk) {
      haptic.select();
      setQuick((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id].slice(-2)));
      return;
    }
    if (left <= 0) {
      haptic.error();
      setRefused(({ n }) => ({ id, n: n + 1 }));
      return;
    }
    (left === 1 ? haptic.confirmed : haptic.select)();
    dispatch({ type: "point", playerId: id, delta: 1 });
  });
  const takeBack = useEvent((id: string) => {
    if (lock.isLocked()) return;
    haptic.select();
    dispatch({ type: "point", playerId: id, delta: -1 });
  });
  const name = useEvent((id: string) => {
    act(() => {
      // Face down again: the phone comes back to this step if the named player leaves.
      setSeen(false);
      dispatch({ type: "name", playerId: id });
    })();
  });

  const asked = drunk ? g.t("games.pointBlank.quickPrompt") : (card?.text ?? "");
  const rows = useMemo(() => rowsLayout(frame, people.map((p) => p.name), asked), [frame, order.players, players, asked]);
  const names = useMemo(() => namesLayout(frame, order.players.length, drunk), [frame, order.players.length, drunk]);
  const over = Math.min(92 * Math.max(1, frame.scale), frame.room * 0.2);
  const heard = result && told && paid;
  const boxes = useMemo(
    () => ({
      ask: handBox(frame),
      // The names are under the fist, or beside it on a phone held sideways.
      secret: handBox(frame, frame.wide ? { fist: true, right: frame.width * 0.4 } : { fist: true, low: names.top - 14 }),
      reading: handBox(frame, { fist: true }),
      choice: handBox(frame, { over }),
      nobody: handBox(frame, { fist: true }),
      heard: handBox(frame, frame.wide ? { over, below: 84 } : { over, low: frame.base - jab.slip.maxHeight - 8 }),
    }),
    [frame, names, over, jab],
  );

  // --- one picture after the other
  const kind: Picture = result ? "result" : phase === "record" ? (beat === null ? "rows" : "now") : phase === "secretName" ? (seen ? "reading" : "secret") : phase === "secretChoice" ? "choice" : "ask";
  const pictureKey = `${cardId}-${kind}`;
  const shownPicture = useRef({ key: pictureKey, n: 1, from: null as Picture | null, kind });
  if (shownPicture.current.key !== pictureKey) shownPicture.current = { key: pictureKey, n: shownPicture.current.n + 1, from: shownPicture.current.kind, kind };
  const { n: order_, from } = shownPicture.current;

  if (phase === "end" || !card) return <LastScene scene={scene} shell={shell} gameId="pointBlank" input={endInput} object={HAND_ON_SHELF} record={{ tally: state.designations, key: "records.pointBlank" }} onAgain={onAgain} />;

  const reader = personOf(state.readerId);
  const named = personOf(state.namedId);
  const alone = winners.length === 1 ? winners[0]! : heard ? named : null;
  const tones = personTones(alone?.id ?? reader.id);
  const cap = POINT_BLANK_CAP[state.level];
  const fingersSaid = g.plural("games.pointBlank.fingers", most);
  const underName = drunk ? undefined : most > cap ? g.t("games.pointBlank.capped", { fingers: fingersSaid, cap }) : fingersSaid;
  const nobody = g.t("penalty.nobody");
  const secret = g.t("games.pointBlank.secretTag");
  const askSecret = g.t("games.pointBlank.secretChoice", { name: named.name });

  const next = act(() => dispatch({ type: "next" }));
  const settle = (action: PointBlankAction, ms: number) => act(() => dispatch(action), calm ? undefined : ms);
  // What the count will look like is known before the tap: the lock lasts as long as the hands.
  const landing = jabTimes(Math.min(16, Math.max(1, drunk ? SOME : most))).lock;
  const cellOf = (id: string) => {
    const cell = rows.cells[order.players.findIndex((p) => p.id === id)];
    return cell ? { ...cell, width: rows.width, height: rows.height } : null;
  };

  // --- the dock says what the drawing has reached
  const t = saying.phase === "end" ? state : saying;
  const seats = t.order.players;
  const at = seats.findIndex((p) => p.id === t.readerId);
  const after_ = seats[at < 0 ? t.order.turn : (at + 1) % seats.length] ?? seats[0]!;
  const ready = t.phase === "record" && (drunk ? quick.length > 0 : left === 0);
  const step = `${cardId}-${t.phase}-${seen ? "seen" : ""}`;
  const half = { height: frame.button, room: (Math.min(frame.width, DOCK_WIDTH) - 32 - 12) / 2 - 26, big: drunk, held: lock.locked || result, waiting: result, step };
  const main = (() => {
    if (t.phase === "read" || (t.phase === "record" && beat !== null)) return <MainRow scene={scene} label={g.t("games.pointBlank.countdown")} step={`${cardId}-read`} waiting={beat !== null} onPress={act(() => count(3), BEAT)} />;
    if (t.phase === "record") return <MainRow scene={scene} label={g.t("games.pointBlank.done")} step={step} waiting={result || (drunk && quick.length === 0)} onPress={settle(drunk ? { type: "quickResult", playerIds: [...quick] } : { type: "done" }, landing)} />;
    if (t.phase === "secretName") return seen ? <MainRow scene={scene} label={g.t("games.pointBlank.hide")} step={step} onPress={act(() => setSeen(false), 300)} /> : <DockRow><DockSay height={frame.button}>{g.t("games.pointBlank.nameSomeone")}</DockSay></DockRow>;
    if (t.phase === "secretChoice")
      return (
        <DockRow>
          <SinkButton {...half} kind="secondary" label={g.t("games.pointBlank.keep")} onPress={settle({ type: "secretChoice", hear: false }, TELL.lock)} />
          <SinkButton {...half} label={g.t("games.pointBlank.hear")} onPress={settle({ type: "secretChoice", hear: true }, TELL.lock)} />
        </DockRow>
      );
    return <MainRow scene={scene} label={deck.length === 0 ? g.t("end.title") : g.t("games.pointBlank.nextCard")} step={step} waiting={t !== state} onPress={next} payer={payers.length === 1 ? payers[0] : undefined} />;
  })();

  const spoken =
    kind === "ask"
      ? beat === null
        ? `${reader.name}. ${card.text}`
        : String(beat)
      : kind === "now"
        ? g.t("games.pointBlank.point")
        : kind === "rows"
          ? asked
          : kind === "secret"
            ? `${reader.name}. ${secret}. ${g.t("games.pointBlank.tapToRead")}`
            : kind === "reading"
              ? card.text
              : kind === "choice"
                ? askSecret
                : heard
                  ? `${named.name}. ${card.text}`
                  : winners.length > 0
                    ? winners.map((w) => g.plural("games.pointBlank.fingersOn", most, { name: w.name })).join(". ")
                    : nobody;

  const drawing = () => {
    switch (kind) {
      case "ask":
        return <Giant scene={scene} box={boxes.ask} reader={reader} text={card.text} figure={beat === null ? null : String(beat)} arrives="rises" idle={beat === null} />;
      case "now":
        return <Now scene={scene} box={boxes.ask} text={g.t("games.pointBlank.point")} />;
      case "rows":
        return (
          <Boards
            scene={scene}
            layout={rows}
            people={people}
            fingers={drunk ? picked : fingers}
            counted={!drunk}
            refused={refused}
            labelOf={(p, n) => (drunk ? p.name : g.plural("games.pointBlank.fingersOn", n, { name: p.name }))}
            minusLabelOf={(p) => g.t("games.pointBlank.removeFinger", { name: p.name })}
            onAdd={add}
            onTakeBack={takeBack}
            question={picture(frame.width - 36, rows.question.words.height, null, ...rows.question.words.lines.map((line, i) => T(0, rows.question.words.size * 0.84 + i * rows.question.words.pitch, line, "title", rows.question.words.size, paint.cream)))}
          />
        );
      case "secret":
        return (
          <>
            <Giant scene={scene} box={boxes.secret} reader={reader} text={secret} sub={g.t("games.pointBlank.tapToRead")} arrives={from === "reading" || from === "choice" ? "squeezes" : "rises"} />
            <Pressable accessibilityRole="button" accessibilityLabel={g.t("games.pointBlank.tapToRead")} onPress={() => !lock.isLocked() && act(() => setSeen(true), 300)()} style={[styles.at, { left: 0, top: frame.head, width: frame.wide ? frame.width * 0.4 : frame.width, height: (frame.wide ? frame.base : names.top - 10) - frame.head }]} />
            {people.map((p, i) => (
              <View key={p.id} style={[styles.at, { left: names.cells[i]!.x, top: names.cells[i]!.y }]}>
                <PersonBoard id={p.id} name={p.name} width={names.width} height={names.height} largest={40} held={false} label={p.name} calm={calm} centred onPress={name} />
              </View>
            ))}
          </>
        );
      case "reading":
        return <Giant scene={scene} box={boxes.reading} reader={reader} text={card.text} arrives="squeezes" />;
      case "choice":
        return <Giant scene={scene} box={boxes.choice} reader={reader} text={askSecret} arrives="squeezes" poked={{ person: named, over }} />;
      case "result":
        if (heard) return <Giant scene={scene} box={boxes.heard} reader={reader} text={card.text} arrives="squeezes" poked={{ person: named, over }} />;
        if (winners.length === 0) return <Giant scene={scene} box={boxes.nobody} reader={reader} text={told ? secret : nobody} sub={told ? nobody : undefined} arrives="squeezes" />;
        return <Jabs scene={scene} layout={jab} times={times} winners={winners} sub={underName} from={winners.map((w) => cellOf(w.id))} />;
    }
  };

  return (
    <Stage
      scene={scene}
      shell={shell}
      gameId="pointBlank"
      status={kind === "rows" && !drunk && left > 0 ? g.plural("games.pointBlank.fingersLeft", left) : result || kind === "rows" ? null : g.plural("games.pointBlank.cardsLeft", deck.length)}
      tones={winners.length > 1 ? { wall: TABLE.deep } : tones}
      dockColour={winners.length > 1 ? TABLE.dock : tones.dock}
      dockKey={beat === null ? `${cardId}-${t.phase}-${ready ? "ready" : seen ? "seen" : ""}` : `${cardId}-read-`}
      spoken={spoken}
      dock={
        <>
          {main}
          {frame.wide ? null : <DockLine>{t.phase === "result" ? <DockLink label={g.t("shell.players")} onPress={shell.showPlayers} /> : <ThenLine template={g.t("shell.then")} personId={after_.id} name={after_.name} onPress={shell.showPlayers} hint={g.t("shell.showPlayers")} />}</DockLine>}
        </>
      }
      front={<SceneTimer frame={frame} seconds={phase === "read" || phase === "record" ? seconds : 0} roundKey={cardId} paused={covered || beat !== null} />}
    >
      <Swipeable
        cardKey={pictureKey}
        order={order_}
        width={frame.width}
        height={frame.height}
        enabled={result && !drunk && !lock.locked}
        calm={calm}
        stays={deck.length === 0}
        onSwipe={next}
        exiting={kind === "result" ? undefined : kind === "now" || kind === "rows" ? (calm ? null : LEAVE.shrink) : null}
      >
        {drawing()}
      </Swipeable>
      {result && paid ? <SlipSpot key={cardId} scene={scene} payers={payers} seats={people.length} at={slipAt} left={jab.slip.left} width={jab.slip.width} bottom={jab.slip.bottom} maxHeight={jab.slip.maxHeight} alone={payers.length === 1 && alone?.id === payers[0]!.player.id} /> : null}
    </Stage>
  );
}

const styles = StyleSheet.create({ at: { position: "absolute" } });
