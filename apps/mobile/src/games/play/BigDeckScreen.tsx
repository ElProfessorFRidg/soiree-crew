import { useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { scaled } from "@crew/design-tokens";
import { bigDeckReducer, cardsLeft, createBigDeck, mathRandom, type BigDeckState, type DrawnCard, type PenaltyLine } from "@crew/games";
import { useT } from "@/i18n";
import { easings } from "@/motion/easing";
import { haptic } from "@/motion/haptics";
import { ThemeProvider } from "@/theme";
import { cardText } from "../cardText";
import { useEngine, useGameUi, useWastedIds } from "../hooks";
import { useGameT } from "../i18n";
import { useIdle } from "../scene/clock";
import { paint, personTones } from "../scene/colours";
import { Card, LEAN, Leaving, SHADE, Torn } from "../scene/deck/Card";
import { Back, CARD_ON_SHELF, Pile, type FaceSpec } from "../scene/deck/DeckArt";
import { boardAt, deckLayout, faceText, namesAtOnce, type DeckLayout, type Place } from "../scene/deck/layout";
import { RuleSheet, RuleStrip } from "../scene/deck/Rule";
import { askNames, CHARGE, deckAfter, DRAW, firstStep, lastPaid, TEAR, uncharged } from "../scene/deck/steps";
import { DockLine, DockLink, ThenLine } from "../scene/Dock";
import type { Key } from "../scene/keys";
import { LEAVE } from "../scene/leave";
import { MainRow } from "../scene/MainRow";
import { FONT } from "../scene/metrics";
import { Part } from "../scene/Part";
import { PersonBoard } from "../scene/PersonBoard";
import { LastScene } from "../scene/SceneEnd";
import { SceneTimer } from "../scene/SceneTimer";
import { SlipSpot } from "../scene/SlipSpot";
import { Stage } from "../scene/Stage";
import { useEvent } from "../scene/useEvent";
import { useLagged } from "../scene/useLagged";
import { SAME_TAP, useScene } from "../scene/useScene";
import { useTimers } from "../scene/useTimers";
import { lastSeen, useSeenCard } from "../seenCards";
import { toEnginePlayer, type TablePlayer } from "../store";
import type { GameEndInput } from "../ui/gameEnd";
import { GameShell, type ShellActions } from "../ui/GameShell";
import { usePayers } from "../ui/penalties";
import { ids, useTable, type GameScreenProps } from "./common";

type Dispatch = (action: Parameters<typeof bigDeckReducer>[1]) => void;
const KIND_LABEL = { dare: "games.bigDeck.kindDare", rule: "games.bigDeck.kindRule", vote: "games.bigDeck.kindVote", minigame: "games.bigDeck.kindMinigame" } as const;

export function BigDeckScreen({ session, content, onAgain }: GameScreenProps) {
  const ui = useGameUi();
  const table = useTable(session);
  const [state, dispatch] = useEngine(
    () => createBigDeck({ players: session.players.map(toEnginePlayer), level: session.level, content: content.bigDeck, rng: mathRandom, seen: lastSeen }),
    bigDeckReducer,
  );
  useSeenCard(state.current?.card.text, session.startedAt);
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
          <DeckScene
            shell={shell}
            state={state}
            dispatch={dispatch}
            players={table.all}
            nameOf={table.nameOf}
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
  state: BigDeckState;
  dispatch: Dispatch;
  players: readonly TablePlayer[];
  nameOf: (id: string | null | undefined) => string;
  wasted: ReadonlySet<string>;
  forfeits: GameScreenProps["content"]["forfeits"];
  seconds: number;
  hold: React.RefObject<(held: boolean) => void>;
  endInput: GameEndInput;
  onAgain: GameScreenProps["onAgain"];
  drunk: boolean;
}

const NO_LINES: readonly PenaltyLine[] = [];

function DeckScene({ shell, state, dispatch, players, nameOf, wasted, forfeits, seconds, hold, endInput, onAgain, drunk }: SceneProps) {
  const g = useGameT();
  const i18n = useT();
  const scene = useScene(drunk);
  const { frame, calm, still, lock, act } = scene;
  const seats = state.order.players;
  const textOf = ({ card, playerId, otherId }: DrawnCard) => cardText(card.text, { player: nameOf(playerId), other: nameOf(otherId) });
  const ruled = state.activeRule !== null;
  const rule = state.activeRule ? textOf(state.activeRule) : "";
  const layout = useMemo(() => deckLayout(frame, drunk, ruled ? { text: rule, button: g.t("games.bigDeck.brokeShort") } : null, seats.length), [frame, drunk, ruled, rule, g, seats.length]);
  const [covered, setCovered] = useState(false);
  hold.current = (held) => {
    setCovered(held);
    if (!held) lock.lock(400);
  };

  const faceOf = (drawn: DrawnCard): FaceSpec => {
    const label = g.t(KIND_LABEL[drawn.card.kind]);
    const name = nameOf(drawn.playerId);
    return { kind: drawn.card.kind, id: drawn.playerId, name, otherId: drawn.otherId, label, set: faceText(layout, name, textOf(drawn), label) };
  };
  const [step, setStep] = useState(() => firstStep(state));
  if (step.state !== state) setStep(deckAfter(step, state, (drawn) => namesAtOnce(drawn.card.kind, drawn.otherId, layout, faceOf(drawn).set)));
  const { view, paid, charge, gone } = step;
  const told = useLagged(step, calm ? 0 : step.dock);
  const current = state.current;
  const drawn = current ?? paid?.card ?? null;
  const face = useMemo(() => (drawn ? faceOf(drawn) : null), [drawn, layout, g, nameOf]);
  const goneFace = useMemo(() => (gone ? faceOf(gone.card) : null), [gone, layout]);
  /** Where the card was let go. */
  const released = useRef(0);

  const { after } = useTimers<"paper">();
  const [paper, setPaper] = useState(84);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [asking, setAsking] = useState(false);
  const payers = usePayers(paid?.lines ?? NO_LINES, players, wasted, forfeits);
  const broke = usePayers(charge ?? NO_LINES, players, wasted, forfeits);

  // --- what a finger does
  const move = (action: Parameters<Dispatch>[0], from = 0) => {
    released.current = from;
    setPicked(new Set());
    dispatch(action);
  };
  const pays = (at: number) => after("paper", calm ? 0 : at + 100, haptic.error);
  const draw = useEvent(act(() => move({ type: "draw" }), calm ? SAME_TAP : DRAW.unlock));
  const settle = act(() => move({ type: "done" }));
  const refuse = act(() => {
    pays(TEAR.slip);
    move({ type: "refuse" });
  });
  const confirm = act(() => {
    pays(CHARGE.slip);
    move({ type: "designate", playerIds: [...picked] });
  });
  const onLeave = useEvent((side: "left" | "right", from: number): void => {
    lock.lock(SAME_TAP);
    haptic.select();
    const refused = side === "left" && state.current?.card.kind === "dare";
    if (refused) pays(TEAR.slip);
    move({ type: refused ? "refuse" : "done" }, from);
  });
  const toggle = useEvent((id: string) => {
    if (lock.isLocked()) return;
    haptic.select();
    setPicked((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id])));
  });
  const breakRule = (id: string) => {
    setAsking(false);
    lock.lock(SAME_TAP);
    haptic.select();
    pays(CHARGE.slip);
    dispatch({ type: "ruleBroken", playerId: id });
  };

  // The deck breathes until somebody draws.
  const breath = useSharedValue(BREATH);
  useIdle(breath, view === "draw" && !still && !charge, { length: BREATH, first: 2_600, every: 4_200, times: 3 });

  const place = view === "names" ? layout.picking : view === "pay" ? layout.paying(paper) : layout.home;
  if (view === "end") return <LastScene scene={scene} shell={shell} gameId="bigDeck" input={endInput} object={CARD_ON_SHELF} record={null} onAgain={onAgain} />;

  const turn = seats[state.order.turn];
  const whoId = drawn?.playerId ?? turn?.id ?? "";
  const tones = personTones(whoId);
  const left = cardsLeft(state);
  const kind = drawn?.card.kind;
  const nobody = ![...picked].some((id) => seats.some((p) => p.id === id));

  // --- the dock, once the drawing has said its part
  const waiting = told !== step;
  const button = { scene, waiting, step: `${told.view}-${told.state.deck.length}-${told.charge ? "charge" : ""}` };
  const said = told.state.current?.card.kind;
  const afterPay = told.state.order.players[told.state.order.turn];
  let row;
  if (told.charge) row = <MainRow {...button} label={i18n.t("common.close")} onPress={act(() => setStep(uncharged))} />;
  else if (told.view === "pay") {
    if (told.state.phase === "end") row = <MainRow {...button} label={g.t("end.title")} onPress={act(() => setStep(lastPaid))} />;
    else row = <MainRow {...button} label={g.t("games.bigDeck.drawsNext", { name: afterPay?.name ?? "" })} onPress={draw} />;
  } else if (told.view === "names") row = <MainRow {...button} waiting={waiting || nobody} label={g.t("games.bigDeck.confirm")} onPress={confirm} />;
  else if (told.view === "card" && said === "dare") row = <MainRow {...button} label={g.t("games.bigDeck.done")} onPress={settle} second={{ label: g.t("games.bigDeck.refuse"), onPress: refuse }} />;
  else if (told.view === "card" && said === "rule") row = <MainRow {...button} label={g.t("games.bigDeck.ruleNoted")} onPress={settle} />;
  else if (told.view === "card") row = <MainRow {...button} label={g.t("games.bigDeck.whoPays")} onPress={act(() => setStep(askNames), 400)} />;
  else row = <MainRow {...button} label={g.t("games.bigDeck.draw")} onPress={draw} />;
  const next = told.view === "pay" || told.charge || told.state.deck.length === 0 ? undefined : told.state.order.players[(told.state.order.turn + 1) % Math.max(1, told.state.order.players.length)];

  // At levels 2 and 3 nothing needs a precise swipe: the buttons do it all.
  const open = view === "card" && !drunk && !charge && !waiting && (kind === "dare" || kind === "rule");
  const spoken = view === "pay" ? null : current ? `${nameOf(current.playerId)}. ${g.t(KIND_LABEL[current.card.kind])}. ${textOf(current)}` : (turn?.name ?? null);
  return (
    <Stage
      scene={scene}
      shell={shell}
      gameId="bigDeck"
      status={g.plural("games.bigDeck.cardsLeft", left)}
      tones={tones}
      dockColour={tones.dock}
      dockKey={button.step}
      spoken={spoken}
      dock={
        <>
          {row}
          {frame.wide ? null : (
            <DockLine>
              {next ? <ThenLine template={g.t("shell.then")} personId={next.id} name={next.name} onPress={shell.showPlayers} hint={g.t("shell.showPlayers")} /> : <DockLink label={g.t("shell.players")} onPress={shell.showPlayers} />}
            </DockLine>
          )}
        </>
      }
      front={
        <>
          <SceneTimer frame={frame} seconds={current ? seconds : 0} roundKey={left} paused={covered || asking || charge !== null} />
          <RuleSheet scene={scene} visible={asking} text={rule} players={seats} onClose={() => setAsking(false)} onPick={breakRule} />
        </>
      }
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        <Table place={place} calm={calm} delay={view === "names" && step.dock === DRAW.dock ? DRAW.names : 0}>
          <DeckOnTable layout={layout} cards={left} full={state.deckSize} id={drawn ? undefined : turn?.id} name={drawn ? undefined : turn?.name} breath={breath} />
          {face && view === "pay" && kind === "dare" ? <Torn key={`torn${left}`} scene={scene} layout={layout} face={face} from={released} /> : null}
          {face && !(view === "pay" && kind === "dare") ? (
            <Card
              key={left}
              scene={scene}
              layout={layout}
              face={face}
              swipe={{
                enabled: open,
                right: g.t(kind === "rule" ? "games.bigDeck.ruleNoted" : "games.bigDeck.done"),
                left: kind === "dare" ? g.t("games.bigDeck.refuse") : null,
                onLeave: (side, from) => {
                  if (lock.isLocked()) return false;
                  onLeave(side, from);
                  return true;
                },
              }}
            />
          ) : null}
          {gone && goneFace && !calm ? <Leaving key={`gone${gone.n}`} gone={gone} face={goneFace} layout={layout} width={frame.width} place={layout.home} from={released} /> : null}
        </Table>
      </View>
      {view === "draw" && !charge ? (
        <Pressable
          accessibilityElementsHidden
          importantForAccessibility="no"
          onPress={draw}
          style={[styles.layer, { left: place.x - layout.card.width / 2, top: place.y - layout.card.height / 2, width: layout.card.width, height: layout.card.height + layout.thick }]}
        />
      ) : null}
      {ruled && !(view === "names" && layout.stripLeaves) ? <RuleStrip key={state.activeRule?.card.id} scene={scene} layout={layout} text={rule} held={charge !== null} onPress={act(() => setAsking(true), 300)} /> : null}
      {view === "names" ? (
        <Animated.View
          key={`names${left}`}
          entering={calm ? undefined : FadeInDown.duration(scaled(200)).delay(scaled(step.dock === DRAW.dock ? 540 : 110))}
          exiting={calm ? undefined : LEAVE.down}
          style={StyleSheet.absoluteFill}
          pointerEvents="box-none"
        >
          <Text style={[styles.title, { left: layout.names.x, top: layout.names.y, width: layout.names.width, fontSize: 24 * Math.min(1.4, layout.scale) }]} allowFontScaling={false}>
            {g.t("games.bigDeck.whoPays")}
          </Text>
          {seats.map((p, i) => {
            const at = boardAt(layout, i);
            return (
              <View key={p.id} style={[styles.layer, { left: at.x, top: at.y }]}>
                <PersonBoard id={p.id} name={p.name} {...layout.names.board} largest={38 * Math.max(1, layout.scale)} on={picked.has(p.id)} toggles held={charge !== null} label={p.name} calm={calm} onPress={toggle} />
              </View>
            );
          })}
        </Animated.View>
      ) : null}
      {view === "pay" && !charge && payers.length > 0 ? (
        <SlipSpot key={`pay${left}`} scene={scene} payers={payers} seats={seats.length} at={kind === "dare" ? TEAR.slip : CHARGE.slip} {...layout.slip} onLayout={(e) => setPaper(e.nativeEvent.layout.height)} />
      ) : null}
      {charge && broke.length > 0 ? <SlipSpot key={`broke${charge[0]?.playerId}${left}`} scene={scene} payers={broke} seats={seats.length} at={CHARGE.slip} {...layout.slip} /> : null}
    </Stage>
  );
}


const BREATH = 900;
const BREATHE: readonly Key[] = [
  { at: 0, ease: "inOut" },
  { at: 225, x: -2, y: -9, r: -2.2, ease: "inOut" },
  { at: 450, x: -2, y: -9, r: -1.7, ease: "inOut" },
  { at: 675, x: 0, y: 0, r: 0.5, ease: "inOut" },
  { at: BREATH, r: 0 },
];

/** The deck with the card on it, moved and shrunk as one thing to leave room for the names or the paper. */
function Table({ place, calm, delay, children }: { place: Place; calm: boolean; delay: number; children: React.ReactNode }) {
  const { x, y, s } = place;
  const ms = calm ? 0 : scaled(280);
  const wait = scaled(delay);
  const style = useAnimatedStyle(() => {
    const to = (value: number) => (ms === 0 ? value : withDelay(wait, withTiming(value, { duration: ms, easing: easings.out })));
    return { transform: [{ translateX: to(x) }, { translateY: to(y) }, { scale: to(s) }] };
  }, [x, y, s, ms, wait]);
  return (
    <Animated.View pointerEvents="box-none" style={[styles.point, style]}>
      {children}
    </Animated.View>
  );
}

function DeckOnTable({ layout, cards, full, id, name, breath }: { layout: DeckLayout; cards: number; full: number; id: string | undefined; name: string | undefined; breath: React.ComponentProps<typeof Part>["clock"] }) {
  const { card, thick } = layout;
  if (cards <= 0) return null;
  const box = { left: -card.width / 2, top: -card.height / 2, width: card.width, height: card.height };
  return (
    <View style={styles.point} pointerEvents="none">
      <View style={[styles.layer, box, { height: card.height + (thick * cards) / Math.max(1, full), borderRadius: card.radius, backgroundColor: SHADE, transform: [{ translateX: 12 }, { translateY: 14 }, { rotate: `${LEAN}deg` }] }]} />
      <View style={[styles.layer, box, { transform: [{ rotate: `${LEAN}deg` }] }]}>
        <View style={styles.layer}>
          <Pile card={card} thick={thick} cards={cards} full={full} />
        </View>
        <Part clock={breath} keys={BREATHE} style={{ width: card.width, height: card.height }}>
          <Back card={card} id={id} name={name} />
        </Part>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { position: "absolute" },
  point: { position: "absolute", left: 0, top: 0, width: 0, height: 0 },
  title: { position: "absolute", fontFamily: FONT.title, color: paint.cream, textAlign: "center" },
});
