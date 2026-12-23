import { router } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { createPicture, GAME_LEVELS, GRIBOUILLE_MIN_PLAYERS, isGribouilleLanguage, type GameLevel, type GribouilleView } from "@crew/games";
import { useT } from "@/i18n";
import { haptic } from "@/motion/haptics";
import { ApiError } from "@/server/api";
import { onLiveHint } from "@/server/liveHints";
import { gribouille, type OpenRoom } from "@/server/gribouilleData";
import { useSession } from "@/server/session";
import { useDefaultCrew } from "@/server/defaultCrew";
import { useAppStore } from "@/state/store";
import { ThemeProvider } from "@/theme";
import { useCopy } from "@/ui/Copyable";
import { showToast } from "@/ui/Toast";
import { useKeyboardCover } from "@/ui/useKeyboardCover";
import { useGameUi } from "../hooks";
import { useGameT, type GameMessageKey } from "../i18n";
import { paint, personTones, TABLE } from "../scene/colours";
import { Dock, DockLine, DockLink, DockRow, DockSay, secondaryWidth, SinkButton } from "../scene/Dock";
import { MainRow } from "../scene/MainRow";
import { FONT } from "../scene/metrics";
import { Board } from "../scene/pencil/Pads";
import { Doodle, Letters, Pencil, WordStrip } from "../scene/pencil/PencilArt";
import { CODE, entryLayout, lobbyLayout, nameRoom, revealLayout, scoresLayout, turnLayout, type Role, type RoomLayout } from "../scene/pencil/room";
import { CodeBoxes, Comes, Cut, Feed, FoundBand, FoundNames, GuessField, Lobby, NearlyStamp, Pad, PaperChoice, Reveal, Scores } from "../scene/pencil/RoomArt";
import { STAMP } from "../scene/pencil/steps";
import { INKS, Panel, Tools } from "../scene/pencil/Tools";
import type { Person } from "../scene/safe/Safes";
import { Stage } from "../scene/Stage";
import { useEvent } from "../scene/useEvent";
import { useScene } from "../scene/useScene";
import { useTimers } from "../scene/useTimers";
import type { TablePlayer } from "../store";
import { GameShell, type ShellActions } from "../ui/GameShell";
import { useGribouilleRoom, type RoomLink } from "./useGribouilleRoom";

const RULES: readonly GameMessageKey[] = ["games.quickDraw.online.rule1", "games.quickDraw.online.rule2", "games.quickDraw.online.rule3"];
const NOBODY: readonly TablePlayer[] = [];
const NO_ID: ReadonlySet<string> = new Set();
const NO_LEDGER = {};
/** A turn that started this long ago comes in; an older one was already there. */
const FRESH = 2_500;
/** Where the dock goes when nothing is asked: under the screen, its line of ink with it. */
const AWAY = -10;

const ERRORS: Record<string, GameMessageKey> = {
  not_found: "games.quickDraw.online.errNotFound",
  started: "games.quickDraw.online.errStarted",
  full: "games.quickDraw.online.errFull",
};

function useErrorText() {
  const g = useGameT();
  /** `typed`: somebody wrote the code, so it is the code that is wrong. */
  return (error: unknown, typed = false): string => {
    const code = error instanceof ApiError && error.failure.kind === "http" ? error.failure.code : "";
    if (typed && code === "not_found") return g.t("games.quickDraw.online.errCode");
    return g.t(ERRORS[code] ?? "games.quickDraw.online.errGeneric");
  };
}

/** O-63 online: the entry (create, join with a code or a room of my crew), then the room. */
export function GribouilleScreen() {
  const [view, setView] = useState<GribouilleView | null>(null);
  const me = useSession((s) => s.session?.userId ?? "");
  if (!view) return <Entry onEnter={setView} />;
  return <Room key={view.id} initial={view} me={me} onNext={setView} onLeft={() => setView(null)} />;
}

// ---- before a room

function Entry({ onEnter }: { onEnter: (view: GribouilleView) => void }) {
  const ui = useGameUi();
  return (
    <GameShell
      gameId="quickDraw"
      players={NOBODY}
      activeIds={NO_ID}
      ledger={NO_LEDGER}
      rules={RULES}
      onStop={() => undefined}
      online
      over
      scene={(shell) => (
        <ThemeProvider force="dark">
          <EntryScene shell={shell} drunk={ui.big} onEnter={onEnter} />
        </ThemeProvider>
      )}
    />
  );
}

function EntryScene({ shell, drunk, onEnter }: { shell: ShellActions; drunk: boolean; onEnter: (view: GribouilleView) => void }) {
  const g = useGameT();
  const scene = useScene(drunk);
  const { frame, calm, lock, act } = scene;
  const errorText = useErrorText();
  const language = useAppStore((s) => s.preferences.language);
  const crew = useDefaultCrew();
  const [level, setLevel] = useState<GameLevel>("normal");
  const [rounds, setRounds] = useState(2);
  const [code, setCode] = useState("");
  const [refused, setRefused] = useState(0);
  const [busy, setBusy] = useState(false);
  /** Null until the first answer: nothing is drawn in their place before that. */
  const [open, setOpen] = useState<OpenRoom[] | null>(null);
  const layout = useMemo(() => entryLayout(frame, drunk), [frame, drunk]);

  const loadOpen = useCallback(() => {
    gribouille
      .open()
      .then(setOpen)
      .catch(() => setOpen((rooms) => rooms ?? []));
  }, []);
  useEffect(() => {
    loadOpen();
    return onLiveHint((hint) => {
      if (hint === "gribouille.changed" || hint === "open") loadOpen();
    });
  }, [loadOpen]);

  const go = async (action: () => Promise<GribouilleView>, typed = false) => {
    if (busy) return;
    setBusy(true);
    try {
      const next = await action();
      haptic.confirmed();
      Keyboard.dismiss();
      onEnter(next);
    } catch (error) {
      haptic.error();
      showToast({ message: errorText(error, typed), tone: "danger" });
      if (typed) {
        setRefused((n) => n + 1);
        setCode("");
      }
      setBusy(false);
    }
  };
  const type = (next: string) => {
    if (next === code) return;
    setCode(next);
    if (next.length === CODE) void go(() => gribouille.join(next), true);
  };

  const seat = open?.find((room) => room.mine);
  const rooms = open?.filter((room) => room !== seat) ?? [];
  const create = act(() => void go(() => gribouille.create({ crewId: crew?.id ?? null, language: isGribouilleLanguage(language) ? language : "en", level, rounds })));
  const main = seat ? { label: g.t("shell.resume"), onPress: act(() => void go(() => gribouille.join(seat.code))) } : { label: g.t("games.quickDraw.online.create"), onPress: create };
  const other = seat ? { label: g.t("games.quickDraw.online.create"), onPress: create } : null;

  const { pad, inside, columns } = layout;
  const across = columns ? inside.width / 2 - 14 : inside.width;
  const join = g.t("games.quickDraw.online.join");
  const joinWidth = secondaryWidth(join, drunk);
  const letters = (
    <CodeBoxes label={g.t("games.quickDraw.online.codeLabel")} hint={g.t("games.quickDraw.online.codePlaceholder")} value={code} length={CODE} cell={layout.cell} busy={busy} refused={refused} calm={calm} onChange={type} />
  );
  const list =
    rooms.length > 0 ? (
      <View style={styles.rooms}>
        <Text style={styles.title}>{g.t("games.quickDraw.online.crewRooms")}</Text>
        {rooms.map((room) => (
          <Animated.View key={room.id} entering={calm ? undefined : FadeInDown.duration(140)} style={styles.room}>
            <View style={styles.shrinks} accessible accessibilityLabel={`${g.t("games.quickDraw.online.roomOf", { name: room.host })}, ${g.t(`levels.${room.level}`)}, ${g.plural("games.quickDraw.online.playersIn", room.players)}`}>
              <Pencil id={room.id} length={across - joinWidth - 12} thick={34} name={room.host} room={nameRoom(across - joinWidth - 12, 34)} />
              <Text style={styles.note} numberOfLines={1} maxFontSizeMultiplier={1.1}>
                {`${g.t(`levels.${room.level}`)}, ${g.plural("games.quickDraw.online.playersIn", room.players)}`}
              </Text>
            </View>
            <SinkButton kind="secondary" label={join} accessibilityLabel={`${join}, ${g.t("games.quickDraw.online.roomOf", { name: room.host })}`} height={drunk ? 60 : 48} big={drunk} room={joinWidth} held={busy || lock.locked} onPress={act(() => void go(() => gribouille.join(room.code)))} />
          </Animated.View>
        ))}
      </View>
    ) : open && layout.doodle > 0 ? (
      <Animated.View entering={calm ? undefined : FadeInDown.duration(140)} style={styles.doodle} pointerEvents="none" aria-hidden>
        <Doodle size={layout.doodle} />
      </Animated.View>
    ) : null;
  const choices = (
    <View style={styles.choices}>
      <PaperChoice label={g.t("levels.label")} value={level} width={across} height={layout.choice} items={GAME_LEVELS.map((value) => ({ value, label: g.t(`levels.${value}`) }))} onChange={(next) => { haptic.select(); setLevel(next); }} />
      <PaperChoice label={g.t("games.quickDraw.online.roundsLabel")} shown value={rounds} width={across} height={layout.choice} items={[1, 2, 3].map((value) => ({ value, label: String(value) }))} onChange={(next) => { haptic.select(); setRounds(next); }} />
    </View>
  );

  return (
    <Stage
      scene={scene}
      shell={shell}
      gameId="quickDraw"
      status={g.t("games.quickDraw.online.lobby")}
      alone
      tones={TABLE}
      dockColour={TABLE.dock}
      dockKey={seat ? "seat" : "new"}
      spoken={null}
      dock={
        <>
          <MainRow scene={scene} step={seat ? "seat" : "new"} label={main.label} onPress={main.onPress} waiting={busy} second={frame.wide ? other : null} />
          {frame.wide ? null : <DockLine>{other ? <DockLink label={other.label} onPress={other.onPress} disabled={busy || lock.locked} /> : null}</DockLine>}
        </>
      }
    >
      <Comes scene={scene} from={pad.y}>
        <Pad box={pad}>
          <ScrollView
            style={[styles.at, { left: inside.x - pad.x, top: inside.y - pad.y, width: inside.width, height: inside.height }]}
            contentContainerStyle={[styles.page, { minHeight: inside.height }, columns && styles.columns]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {columns ? (
              <>
                <View style={[styles.column, { width: across }]}>
                  {letters}
                  {list}
                </View>
                <View style={{ width: across }}>{choices}</View>
              </>
            ) : (
              <>
                {letters}
                {list}
                {choices}
              </>
            )}
          </ScrollView>
        </Pad>
      </Comes>
    </Stage>
  );
}

// ---- in a room

interface RoomProps {
  initial: GribouilleView;
  me: string;
  /** The same people again, in another room. */
  onNext: (view: GribouilleView) => void;
  onLeft: () => void;
}

function Room({ initial, me, onNext, onLeft }: RoomProps) {
  const g = useGameT();
  const ui = useGameUi();
  const link = useGribouilleRoom(initial, me);
  const { room } = link;

  // The room is gone: tell the player, then back to the entry.
  useEffect(() => {
    if (!link.gone) return;
    showToast({ message: g.t("games.quickDraw.online.errNotFound"), tone: "danger" });
    onLeft();
  }, [link.gone, g, onLeft]);

  const players: TablePlayer[] = useMemo(() => room.players.map((p) => ({ id: p.id, name: p.name, noAlcohol: false, guest: false, crewMemberId: p.id })), [room.players]);
  const activeIds = useMemo(() => new Set(room.players.filter((p) => !p.left).map((p) => p.id)), [room.players]);
  const giveUpSeat = () => {
    void gribouille.leave(room.id).catch(() => undefined);
    onLeft();
  };
  const leave = () => {
    giveUpSeat();
    router.replace("/(tabs)/games");
  };
  const waiting = room.phase === "lobby";
  return (
    <GameShell
      gameId="quickDraw"
      players={players}
      activeIds={activeIds}
      ledger={NO_LEDGER}
      rules={RULES}
      playerNote={(id) => g.plural("games.quickDraw.points", room.players.find((p) => p.id === id)?.score ?? 0)}
      onStop={leave}
      online
      over={waiting || room.phase === "end"}
      onBack={waiting ? giveUpSeat : leave}
      scene={(shell) => (
        <ThemeProvider force="dark">
          <RoomScene shell={shell} link={link} me={me} drunk={ui.big} onNext={onNext} onEntry={giveUpSeat} onLeave={leave} />
        </ThemeProvider>
      )}
    />
  );
}

/** Whole seconds left on the server's clock. The screen is drawn again when that number changes, not before. */
function useSeconds(turn: GribouilleView["turn"], running: boolean, offset: () => number): number {
  const read = () => (turn ? Math.min(turn.timeLimitMs / 1000, Math.max(0, Math.ceil((turn.startedAt + turn.timeLimitMs - Date.now() - offset()) / 1000))) : 0);
  const latest = useRef(read);
  latest.current = read;
  const [, setSeen] = useState(0);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setSeen(latest.current()), 200);
    return () => clearInterval(timer);
  }, [running]);
  return read();
}

interface SceneProps {
  shell: ShellActions;
  link: RoomLink;
  me: string;
  drunk: boolean;
  onNext: (view: GribouilleView) => void;
  onEntry: () => void;
  onLeave: () => void;
}

function RoomScene({ shell, link, me, drunk, onNext, onEntry, onLeave }: SceneProps) {
  const g = useGameT();
  const i18n = useT();
  const scene = useScene(drunk);
  const { frame, calm, lock, act } = scene;
  const errorText = useErrorText();
  const { after } = useTimers<"near">();
  const keyboard = useKeyboardCover();
  const { copied, copy } = useCopy();
  const { room, transport } = link;
  const { phase, turn } = room;
  const drawing = phase === "drawing" && turn !== null;
  const index = turn?.index ?? -1;

  const nameOf = useCallback((id: string) => room.players.find((p) => p.id === id)?.name ?? room.ranking.find((p) => p.id === id)?.name ?? "", [room.players, room.ranking]);
  const personOf = (id: string): Person => ({ id, name: nameOf(id) });
  const drawer = personOf(turn?.drawerId ?? "");
  const drawerTones = personTones(drawer.id);
  const found = room.players.filter((p) => p.guessed && p.id !== drawer.id);
  const role: Role = drawer.id === me ? "draws" : room.players.some((p) => p.id === me && p.guessed) ? "found" : "guesses";

  // --- the sheet
  const [picture] = useState(() => createPicture(transport));
  const drawn = useSyncExternalStore(picture.subscribe, () => transport.sentCount() > 0 || picture.strokes().length > 0);
  const [colour, setColour] = useState(INKS[0]!.colour);
  const [guess, setGuess] = useState("");
  const [sending, setSending] = useState(false);
  const [wrong, setWrong] = useState(0);
  const [near, setNear] = useState(0);
  useLayoutEffect(() => {
    picture.forget();
    setColour(INKS[0]!.colour);
    setGuess("");
    setNear(0);
  }, [index]);
  const undo = useEvent(() => picture.undo());
  const wipe = useEvent(() => picture.wipe());

  // --- what the others try. The room keeps the last lines of the turn before: they are not about this drawing.
  const heard = useRef({ index, after: 0, last: 0 });
  if (heard.current.index !== index) heard.current = { index, after: heard.current.last, last: heard.current.last };
  heard.current.last = room.feed.at(-1)?.id ?? heard.current.last;
  const { after: before } = heard.current;
  const talk = useMemo(() => room.feed.filter((line) => line.id > before), [room.feed, before]);

  // --- a small physical answer when something happens to this phone
  useEffect(() => {
    if (role === "found" && drawing) haptic.confirmed();
  }, [role]);
  useEffect(() => {
    if (drawing && role === "draws") haptic.heavy();
  }, [index, drawing]);

  // --- where everything goes. The sheet that is torn is the one that was on this screen.
  const plan = { keyboard: drawing ? keyboard : 0, drunk, climbs: shell.goHome === null };
  const layout = useMemo(() => turnLayout(frame, role, plan), [frame, role, plan.keyboard, drunk, plan.climbs]);
  const played = useRef<{ index: number; frame: typeof frame; layout: RoomLayout } | null>(null);
  if (drawing) played.current = { index, frame, layout };
  const board = played.current?.index === index && played.current.frame === frame ? played.current.layout : layout;
  const lobby = useMemo(() => lobbyLayout(frame, room.players.length), [frame, room.players.length]);
  const count = useSeconds(turn, drawing, link.clockOffset);

  // --- what goes to the server
  const [busy, setBusy] = useState(false);
  const send = async (action: () => Promise<GribouilleView>, then: (view: GribouilleView) => void = link.apply) => {
    if (busy) return;
    setBusy(true);
    try {
      then(await action());
    } catch (error) {
      haptic.error();
      showToast({ message: errorText(error), tone: "danger" });
      void link.refresh();
    } finally {
      setBusy(false);
    }
  };
  const tryWord = useEvent(async () => {
    const text = guess.trim();
    if (!text || sending) return;
    setSending(true);
    setGuess("");
    try {
      const { result } = await gribouille.guess(room.id, text);
      if (result === "close") {
        haptic.heavy();
        setNear((n) => n + 1);
        after("near", STAMP, () => setNear(0));
      } else if (result === "wrong") {
        haptic.select();
        setWrong((n) => n + 1);
      }
      void link.refresh();
    } catch (error) {
      setGuess(text);
      haptic.error();
      showToast({ message: errorText(error), tone: "danger" });
    } finally {
      setSending(false);
    }
  });

  // --- the end
  const [top, next] = room.ranking;
  const winner = phase === "end" && top && top.score > 0 && top.score > (next?.score ?? 0) ? top : null;
  const verdict = winner ? g.t("games.quickDraw.online.winner", { name: winner.name }) : g.t("end.noWinner");
  const scores = useMemo(() => scoresLayout(frame, verdict, room.ranking), [frame, verdict, room.ranking]);
  const again = room.hostId === me ? act(() => void send(() => gribouille.create({ crewId: room.crewId, language: room.language, level: room.level, rounds: room.rounds }), onNext)) : act(onEntry);

  // --- the dock
  const missing = Math.max(0, GRIBOUILLE_MIN_PLAYERS - room.players.filter((p) => p.connected).length);
  // Anyone may start once the host's phone is gone; the server applies the same rule.
  const canStart = room.hostId === me || !room.players.some((p) => p.id === room.hostId && p.connected);
  const aside = drawing && layout.aside;
  const said = { found: g.t("games.quickDraw.online.feedFound"), guess: g.t("games.quickDraw.online.feedGuess"), hidden: g.t("games.quickDraw.online.feedHidden") };
  const feed = (most: number, empty = "") => <Feed scene={scene} lines={talk} most={most} line={layout.line} nameOf={nameOf} said={said} empty={empty} hangs={aside} />;
  const watching = g.t("games.quickDraw.online.watching", { name: drawer.name });

  const tools = <Tools height={layout.tool} width={layout.panel.width} colour={colour} ground={drawerTones.dock} onColour={setColour} onUndo={undo} onWipe={wipe} />;
  const names = found.length > 0 ? <FoundNames people={found} width={layout.panel.width} height={layout.chip} /> : null;
  const ask = <GuessField scene={scene} value={guess} placeholder={g.t("games.quickDraw.online.guessPlaceholder")} sendLabel={g.t("games.quickDraw.online.send")} height={layout.field} width={layout.panel.width} busy={sending} wrong={wrong} onChange={setGuess} onSend={tryWord} />;
  const waits = (
    <Text style={styles.waits} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1}>
      {g.t("games.quickDraw.online.waitingOthers")}
    </Text>
  );
  const hands =
    role === "draws" ? (
      <>
        {tools}
        {names ?? feed(1)}
        {aside && names ? <View style={styles.under}>{feed(Math.max(0, layout.lines - 1))}</View> : null}
      </>
    ) : role === "found" ? (
      <>
        {waits}
        {feed(layout.lines)}
      </>
    ) : aside ? (
      <>
        {ask}
        <View style={styles.under}>{feed(layout.lines, watching)}</View>
      </>
    ) : (
      <>
        {layout.lines > 0 ? <View style={styles.over}>{feed(layout.lines, watching)}</View> : null}
        {ask}
      </>
    );
  const others = { label: g.t("end.otherGames"), onPress: act(onLeave) };
  const dock =
    phase === "lobby" ? (
      <>
        {canStart ? (
          <MainRow scene={scene} step="lobby" label={missing > 0 ? g.plural("games.quickDraw.online.needPlayers", missing) : g.t("games.quickDraw.online.start")} waiting={missing > 0 || busy} onPress={act(() => void send(() => gribouille.start(room.id)))} />
        ) : (
          <DockRow>
            <DockSay height={frame.button}>{g.t("games.quickDraw.online.waitHost", { name: nameOf(room.hostId) })}</DockSay>
          </DockRow>
        )}
        {frame.wide ? null : (
          <DockLine>
            <DockLink label={copied ? i18n.t("common.copied") : g.t("games.quickDraw.online.copyCode")} onPress={() => copy(room.code)} />
          </DockLine>
        )}
      </>
    ) : phase === "end" ? (
      <>
        <MainRow scene={scene} step="end" label={g.t("end.again")} waiting={busy} onPress={again} second={frame.wide ? others : null} />
        {frame.wide ? null : (
          <DockLine>
            <DockLink label={others.label} onPress={others.onPress} disabled={lock.locked} />
          </DockLine>
        )}
      </>
    ) : drawing && !aside ? (
      hands
    ) : null;
  const dockHeight = phase === "lobby" || phase === "end" ? frame.dock : drawing && !aside ? layout.panel.height : AWAY;

  // --- the word, or its letters
  const strip = layout.strip;
  const canSwap = drawing && role === "draws" && (turn?.swapsLeft ?? 0) > 0 && !drawn && found.length === 0;
  const swap = g.t("games.quickDraw.swap");
  const swapWidth = canSwap ? secondaryWidth(swap) + 12 : 0;
  const word = turn?.word ?? "";
  const clue = !drawing || !strip ? null : role === "draws" ? (
    <View style={{ width: strip.width, height: strip.height }}>
      <View accessible accessibilityLabel={`${g.t("games.quickDraw.online.yourWord")}. ${word}`}>
        <WordStrip top={g.t("games.quickDraw.online.yourWord")} word={word} width={strip.width} height={strip.height} room={strip.width - 40 - swapWidth} />
      </View>
      {canSwap ? (
        <View style={[styles.swap, { height: strip.height - 7 }]}>
          <SinkButton kind="secondary" label={swap} height={Math.min(44, strip.height - 22)} room={swapWidth} held={busy || lock.locked} onPress={act(() => void send(() => gribouille.swap(room.id)))} />
        </View>
      ) : null}
    </View>
  ) : (
    <View accessible accessibilityLabel={turn.mask.join(" ")}>
      <Letters mask={turn.mask} width={strip.width} height={strip.height} />
    </View>
  );

  const was = word ? g.t("games.quickDraw.itWas", { word }) : "";
  const reason = g.t(turn?.endReason === "allFound" ? "games.quickDraw.online.endAllFound" : turn?.endReason === "drawerGone" ? "games.quickDraw.online.endDrawerGone" : "games.quickDraw.online.endTimeUp");
  const gains = useMemo(() => (phase === "reveal" && turn ? room.players.filter((p) => (turn.gained[p.id] ?? 0) > 0).map((p) => ({ id: p.id, name: p.name, points: turn.gained[p.id]! })) : []), [phase, turn, room.players]);
  const shown = useMemo(() => revealLayout(frame, board.canvas, gains.length), [frame, board.canvas, gains.length]);
  const got = role === "found" && turn?.word ? g.t("games.quickDraw.online.youFound", { word: turn.word, points: turn.gained[me] ?? 0 }) : null;

  const tones = phase === "end" ? (winner ? personTones(winner.id) : TABLE) : turn && phase !== "lobby" ? drawerTones : TABLE;
  const name = g.t("games.quickDraw.name");
  const status = phase === "lobby" ? g.t("games.quickDraw.online.lobby") : phase === "end" ? g.t("games.quickDraw.online.resultsTitle") : !drawing ? null : role === "draws" ? g.t("games.quickDraw.online.youDraw") : g.t("games.quickDraw.online.drawerLine", { name: drawer.name });
  const info = copied ? i18n.t("common.copied") : [g.plural("games.quickDraw.online.playersIn", room.players.length), g.plural("games.quickDraw.online.roundsValue", room.rounds), g.t(`levels.${room.level}`)].join(", ");
  const dockKey = `${phase}-${phase === "drawing" ? `${index}-${role}` : ""}`;
  return (
    <Stage
      scene={scene}
      shell={shell}
      gameId="quickDraw"
      title={turn && phase !== "lobby" && phase !== "end" ? `${name}, ${turn.index + 1}/${turn.total}` : name}
      status={status}
      bare={drawing && layout.high}
      helpHidden={drawing}
      tones={tones}
      dockColour={tones.dock}
      dockKey=""
      dock={null}
      spoken={phase === "reveal" ? `${was} ${reason}` : phase === "end" ? verdict : (got ?? null)}
      front={
        <>
          {/* Placed from the top: some phones make the window shorter for the keyboard, others do not. */}
          <View style={[styles.floor, { height: frame.height }]} pointerEvents="box-none">
            <Dock height={dockHeight} colour={tones.dock} padding={drawing ? layout.padding : frame.padding} fade={calm ? 0 : 220}>
              <Animated.View key={dockKey} entering={calm ? undefined : FadeInDown.duration(140)}>
                {dock}
              </Animated.View>
            </Dock>
          </View>
          {aside ? (
            <Panel key={`${index}-hands`} scene={scene} layout={layout} colour={drawerTones.dock}>
              {clue ? <View style={styles.clue}>{clue}</View> : null}
              {hands}
            </Panel>
          ) : null}
          {link.offline ? <Cut scene={scene} text={g.t("games.quickDraw.online.reconnecting")} /> : null}
        </>
      }
    >
      {phase === "lobby" ? (
        <Lobby
          scene={scene}
          layout={lobby}
          code={room.code}
          codeLabel={`${g.t("games.quickDraw.online.code", { code: room.code })}. ${g.t("games.quickDraw.online.copyCode")}`}
          info={info}
          onCopy={() => copy(room.code)}
          people={room.players.map((p) => ({ id: p.id, name: p.id === me ? `${p.name} (${g.t("games.quickDraw.online.you")})` : p.name, away: !p.connected }))}
          awayLabel={g.t("games.quickDraw.online.offlineTag")}
        />
      ) : null}
      {drawing ? (
        <>
          <Board
            key={`${index}-board`}
            scene={scene}
            layout={layout}
            person={drawer}
            transport={transport}
            picture={picture}
            colour={colour}
            enabled={role === "draws"}
            running
            label={g.t("games.quickDraw.canvas")}
            count={count}
            seconds={turn.timeLimitMs / 1000}
            countLabel={g.t("shell.timerLabel")}
            from={null}
            comes={Date.now() + link.clockOffset() - turn.startedAt < FRESH}
          />
          {strip && !aside ? <View style={[styles.at, { left: strip.x, top: strip.y }]} pointerEvents="box-none">{clue}</View> : null}
          {got ? <FoundBand key={`${index}-band`} scene={scene} box={layout.band} id={me} text={got} /> : null}
          {near > 0 && role === "guesses" ? <NearlyStamp key={near} scene={scene} sheet={layout.pad} text={g.t("games.quickDraw.online.closeOne")} /> : null}
          {keyboard > 0 ? <Pressable accessible={false} onPress={Keyboard.dismiss} style={[styles.at, { left: 0, right: 0, top: frame.head, height: Math.max(0, layout.panel.y - frame.head) }]} /> : null}
        </>
      ) : null}
      {phase === "reveal" && turn ? <Reveal key={`${index}-reveal`} scene={scene} board={board} layout={shown} picture={picture} drawer={drawer} was={was} reason={reason} gains={gains} /> : null}
      {phase === "end" ? <Scores scene={scene} layout={scores} ranking={room.ranking} /> : null}
    </Stage>
  );
}

const styles = StyleSheet.create({
  at: { position: "absolute" },
  floor: { position: "absolute", left: 0, right: 0, top: 0 },
  page: { justifyContent: "space-between", gap: 20, paddingBottom: 4 },
  columns: { flexDirection: "row", gap: 28 },
  column: { gap: 16 },
  choices: { gap: 14 },
  rooms: { gap: 10 },
  title: { fontFamily: FONT.bold, fontSize: 18, lineHeight: 23, color: paint.ink },
  room: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  shrinks: { flexShrink: 1, gap: 3 },
  note: { fontFamily: FONT.body, fontSize: 16, lineHeight: 20, color: paint.ink },
  doodle: { alignItems: "center" },
  waits: { height: 34, paddingHorizontal: 16, fontFamily: FONT.title, fontSize: 21, lineHeight: 27, textAlign: "center", color: paint.cream },
  under: { marginTop: 12 },
  over: { marginBottom: 8 },
  clue: { paddingHorizontal: 16, marginBottom: 12 },
  swap: { position: "absolute", right: 14, top: 2, justifyContent: "center" },
});
