import { useEffect, useLayoutEffect, useMemo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn, useSharedValue, type SharedValue } from "react-native-reanimated";
import type { PlayingCard } from "@crew/games";
import { bigWords } from "../bigWords";
import { play, run, useIdle } from "../clock";
import { later, type Key } from "../keys";
import { Part } from "../Part";
import type { Scene } from "../useScene";
import { Words } from "../Words";
import { Back, Bit, Clash, Face, Fist, Total, Wreck } from "./FistArt";
import { fallen, FIST, held, WRIST, type FaceLayout } from "./layout";
import { BLOW, HIT, RISE, type FaceStep } from "./steps";

const REST: readonly Key[] = [{ at: 0 }];
const BACK_TURNS: readonly Key[] = [{ at: BLOW.flip, sx: 1, ease: "in" }, { at: BLOW.flip + 90, sx: 0 }, { at: BLOW.flip + 91, o: 0 }];
const FACE_TURNS: readonly Key[] = [{ at: BLOW.flip + 89, sx: 0, o: 0 }, { at: BLOW.flip + 90, o: 1, ease: "out" }, { at: BLOW.flip + 200, sx: 1 }];
/** From here on they fly on their own. */
const DROPPED: readonly Key[] = [{ at: 0, o: 1 }, { at: HIT + 19, o: 1 }, { at: HIT + 20, o: 0 }];
const CLASH: readonly Key[] = [
  { at: HIT - 1, s: 0.1, r: -14, o: 0 },
  { at: HIT, s: 0.25, o: 1, ease: "burst" },
  { at: HIT + 120, s: 1.14, r: 0, ease: "inOut" },
  { at: HIT + 220, s: 1 },
];
const SHAKE: readonly Key[] = [{ at: HIT, x: 0, y: 0 }, { at: HIT + 40, x: 5, y: -7 }, { at: HIT + 85, x: -4, y: 5 }, { at: HIT + 150, x: 0, y: 0 }];
const WORD: readonly Key[] = [{ at: BLOW.word, s: 1.5, o: 0 }, { at: BLOW.word + 30, s: 1.4, o: 1, ease: "slam" }, { at: BLOW.word + 200, s: 1 }];
const COUNTED: readonly Key[] = [{ at: BLOW.word, s: 0.6, o: 0, ease: "slam" }, { at: BLOW.word + 160, s: 1, o: 1 }];
const IMPATIENT: readonly Key[] = [{ at: 0, y: 0, ease: "inOut" }, { at: 150, y: 6, ease: "inOut" }, { at: 290, y: -9, ease: "inOut" }, { at: 500, y: 0 }];
const IDLE = 500;
const BITS = [[-0.86, 0.1, 260], [-0.5, 0.62, -300], [0.1, 0.8, 200], [0.62, 0.5, -240], [0.95, 0.02, 320], [0.3, -0.3, 180]] as const;

/** One player's half, turned towards them: inside, everything is drawn from their edge up. */
export function Half({ layout, side, children, front = false }: { layout: FaceLayout; side: 0 | 1; children: ReactNode; front?: boolean }) {
  const { span, deep, sides } = layout;
  const { cx, cy, turn } = sides[side];
  return (
    <View pointerEvents="box-none" style={[styles.layer, { left: cx - span / 2, top: cy - deep / 2, width: span, height: deep, transform: [{ rotate: `${turn}deg` }] }, front && styles.front]}>
      {children}
    </View>
  );
}

export interface Fighter {
  id: string;
  name: string;
}

interface Props {
  scene: Scene;
  layout: FaceLayout;
  players: readonly [Fighter, Fighter];
  hands: FaceStep["state"]["hands"];
  before: FaceStep["before"];
  letter: (card: PlayingCard) => string;
  /** What is written on the cuff for a hand of several cards, or null. */
  total: (hand: readonly PlayingCard[]) => string | null;
  /** Who goes down, once the cards are turned. Null while they are hidden. */
  down: readonly [boolean, boolean] | null;
  /** What the losing half says. */
  words: string;
}

/** One round: two fists rise, show their cards, and hit. Mounted again at each round. */
export function Duel({ scene, layout, players, hands, before, letter, total, down, words }: Props) {
  const { calm, still } = scene;
  const enter = useSharedValue<number>(calm || !before ? RISE.length : 0);
  useEffect(() => {
    if (before) play(enter, RISE.length, calm);
  }, []);
  const clock = useSharedValue(0);
  const revealed = down !== null;
  useLayoutEffect(() => {
    if (!revealed) return;
    if (calm) clock.value = BLOW.length;
    else run(clock, BLOW.length);
  }, [revealed]);
  const idle = useSharedValue(IDLE);
  useIdle(idle, !revealed && !still, { length: IDLE, first: 1_600, every: 3_800, times: 3 });

  const { k, deep, foot, push, middle } = layout;
  const flat = deep - layout.wreck;
  const keys = useMemo(() => {
    const strike: Key[] = [
      { at: 0, y: 0, s: 1, ease: "out" },
      { at: BLOW.pull, s: 0.92, ease: "in" },
      { at: HIT - 10, y: -12 * k, sx: 1, sy: 1.04 },
    ];
    return {
      win: [...strike, { at: HIT, ease: "out" }, { at: HIT + 80, y: -push - 14 * k, s: 1.02, ease: "inOut" }, { at: HIT + 200, y: -push, s: 1 }] satisfies Key[],
      lose: [...strike, { at: HIT, ease: "in" }, { at: HIT + 70, y: flat - (deep - foot), sx: 1.14, sy: 0.5 }, { at: HIT + 71, o: 0 }] satisfies Key[],
      wreck: [
        { at: HIT + 69, o: 0 },
        { at: HIT + 70, o: 1, sx: 1.08, sy: 1.3, ease: "out" },
        { at: HIT + 130, sx: 1.12, sy: 0.72, ease: "inOut" },
        { at: HIT + 200, sx: 0.97, sy: 1.1, ease: "inOut" },
        { at: HIT + 270, s: 1 },
      ] satisfies Key[],
      // They come out of the edge and go back into it: nothing ever crosses the header.
      rise: [{ at: 99, o: 0 }, { at: 100, o: 1, sx: 0.8, sy: 0.03, ease: "out" }, { at: 340, sx: 1.02, sy: 1.05, ease: "inOut" }, { at: RISE.length, s: 1 }] satisfies Key[],
      sink: [{ at: 0, y: -push, ease: "in" }, { at: 150, y: 0, sx: 0.8, sy: 0.03 }, { at: 151, o: 0 }] satisfies Key[],
      clear: [{ at: 0, o: 1, ease: "in" }, { at: 130, y: 70 * k, o: 0 }] satisfies Key[],
    };
  }, [layout]);

  const fist = (side: 0 | 1, hand: readonly PlayingCard[], shown: "back" | "turning" | "face") => {
    const { id, name } = players[side];
    const sum = shown !== "back" && !(down && down[side]) ? total(hand) : null;
    return (
      <>
        <Part clock={clock} keys={shown === "turning" && down?.[side] ? DROPPED : REST} style={styles.point}>
          <Cards k={k} id={id} hand={hand} shown={shown} clock={clock} letter={letter} />
        </Part>
        <Fist k={k} id={id} name={name} arm={(foot + 150) / k} />
        {sum ? (
          <Part clock={clock} keys={shown === "turning" ? COUNTED : REST} style={styles.point}>
            <Total k={k} text={sum} />
          </Part>
        ) : null}
      </>
    );
  };
  const origin = [styles.point, { left: layout.span / 2, top: deep - foot }];
  const wreckAt = [styles.point, { left: layout.span / 2, top: flat }];
  const lost = (side: 0 | 1, hand: readonly PlayingCard[], fresh: boolean) => (
    <Beaten layout={layout} hand={hand} clock={fresh ? clock : null} calm={calm} letter={letter} total={total(hand)} words={words}>
      <View style={wreckAt}>
        <Part clock={clock} keys={fresh ? keys.wreck : REST} style={styles.point}>
          {/* On a small phone the paper lies over the cuff: the words beside the cards say the name. */}
          <Wreck k={k} id={players[side].id} name={layout.covered ? "" : players[side].name} />
        </Part>
      </View>
    </Beaten>
  );
  const fell = before && !calm ? before.result.loserId : undefined;
  const wasDown = (side: 0 | 1) => fell === null || (fell !== undefined && players[side].id === fell);
  const both = down?.[0] && down[1];
  const towards = both || !down ? 0 : (down[1] ? -1 : 1) * 10 * k;
  return (
    <Part clock={clock} keys={revealed ? SHAKE : REST} style={StyleSheet.absoluteFill}>
      {down ? (
        <View style={[styles.point, { left: middle.x + (layout.across ? towards : 0), top: middle.y + (layout.across ? 0 : towards) }]}>
          <Animated.View entering={calm && !still ? FadeIn.duration(150) : undefined} style={styles.point}>
            <Part clock={clock} keys={CLASH} style={styles.point}>
              <Clash k={Math.min(1.5, k * (both ? 0.82 : 1.05))} turned={layout.across} />
            </Part>
          </Animated.View>
        </View>
      ) : null}
      {([0, 1] as const).map((side) => (
        <Half key={side} layout={layout} side={side} front={down !== null && !down[side]}>
          {fell !== undefined ? (
            <Part clock={enter} keys={wasDown(side) ? keys.clear : keys.sink} style={wasDown(side) ? StyleSheet.absoluteFill : origin}>
              {wasDown(side) ? null : fist(side, before!.hands[side], "face")}
              {wasDown(side) ? lost(side, before!.hands[side], false) : null}
            </Part>
          ) : null}
          <Part clock={enter} keys={before ? keys.rise : REST} style={origin}>
            <Part clock={idle} keys={IMPATIENT} style={styles.point}>
              <Part clock={clock} keys={down ? (down[side] ? keys.lose : keys.win) : REST} style={styles.point}>
                {fist(side, hands[side], revealed ? "turning" : "back")}
              </Part>
            </Part>
          </Part>
          {down?.[side] ? lost(side, hands[side], true) : null}
          {down?.[side] && !calm ? <Debris layout={layout} clock={clock} id={players[side].id} /> : null}
        </Half>
      ))}
    </Part>
  );
}

/** A fan of cards behind the fingers. While they are hidden there is nothing on the screen that knows them. */
function Cards({ k, id, hand, shown, clock, letter }: { k: number; id: string; hand: readonly PlayingCard[]; shown: "back" | "turning" | "face"; clock: SharedValue<number>; letter: (card: PlayingCard) => string }) {
  const places = held(hand.length);
  const turning = shown === "turning";
  // The one in the middle stands in front of the two others.
  const order = hand.length === 3 ? [0, 2, 1] : hand.map((_, i) => i);
  return (
    <>
      {order.map((i) => {
        const { width, height, turn } = places[i]!;
        const inside = { left: (-width / 2) * k, top: (-FIST.tall + 2 - WRIST) * k, width: width * k, height: height * k };
        const wait = i * 30;
        return (
          <View key={i} style={[styles.point, { top: WRIST * k, transform: [{ rotate: `${turn}deg` }] }]}>
            {shown === "face" ? null : (
              <Turning clock={clock} keys={turning ? BACK_TURNS : REST} wait={wait} style={inside}>
                <Back k={k} id={id} width={width} height={height} />
              </Turning>
            )}
            {shown === "back" ? null : (
              <Turning clock={clock} keys={turning ? FACE_TURNS : REST} wait={wait} style={inside}>
                <Face k={k} card={hand[i]!} letter={letter(hand[i]!)} width={width} height={height} />
              </Turning>
            )}
          </View>
        );
      })}
    </>
  );
}

function Turning({ clock, keys, wait, style, children }: { clock: SharedValue<number>; keys: readonly Key[]; wait: number; style: object; children: ReactNode }) {
  const track = useMemo(() => (keys === REST ? keys : later(keys, wait)), [keys, wait]);
  return (
    <Part clock={clock} keys={track} style={style}>
      {children}
    </Part>
  );
}

/** The half that lost: its cards and what happened above, the flat fist under them. The paper comes last, from the screen. */
function Beaten({ layout, hand, clock, calm, letter, total, words, children }: { layout: FaceLayout; hand: readonly PlayingCard[]; clock: SharedValue<number> | null; calm: boolean; letter: (card: PlayingCard) => string; total: string | null; words: string; children: ReactNode }) {
  const done = useSharedValue<number>(BLOW.length);
  const time = clock ?? done;
  const { k, row, span, deep, foot } = layout;
  const { cards, words: room } = useMemo(() => fallen(layout, hand.length), [layout, hand.length]);
  const flights = useMemo(
    () =>
      cards.map((c, i): Key[] => {
        const place = held(hand.length)[i]!;
        // From where the fist held it, over itself once, to its place beside the words.
        const from = { x: span / 2 + Math.sin((place.turn * Math.PI) / 180) * 150 * k - c.x, y: deep - foot - 250 * k - (row.top + row.height / 2) };
        const t = HIT + 20 + i * 25;
        return [
          { at: t - 1, o: 0 },
          { at: t, o: 1, ...from, r: place.turn, s: (place.width * k) / c.width, ease: "burst" },
          { at: t + 260, x: 0, y: 0, r: c.turn - 368, s: 1, ease: "inOut" },
          { at: t + 330, r: c.turn - 360 },
        ];
      }),
    [cards, layout],
  );
  const shout = useMemo(() => bigWords(words, room.width, row.height * (total ? 0.72 : 0.96), 66 * Math.max(1, k * 0.8), 2), [words, room, row, total]);
  const tall = shout.lines.length * shout.pitch + (total ? row.height * 0.28 : 0);
  return (
    <>
      {children}
      <Animated.View entering={calm && clock ? FadeIn.duration(150) : undefined} style={StyleSheet.absoluteFill}>
        {cards.map((c, i) => {
          const scale = c.width / 118;
          return (
            <Part key={i} clock={time} keys={flights[i]!} style={{ left: c.x - c.width / 2, top: row.top + (row.height - c.height) / 2, width: c.width, height: c.height }}>
              <Face k={scale} card={hand[i]!} letter={letter(hand[i]!)} width={118} height={c.height / scale} torn />
            </Part>
          );
        })}
        <Part clock={time} keys={WORD} style={{ left: room.x, top: row.top + (row.height - tall) / 2, width: room.width, height: tall }}>
          <Words words={shout} width={room.width} />
          {total ? (
            <View style={[styles.layer, { left: 0, top: shout.lines.length * shout.pitch }]}>
              <Words words={bigWords(total, room.width, row.height * 0.27, 30, 1)} width={room.width} />
            </View>
          ) : null}
        </Part>
      </Animated.View>
    </>
  );
}

/** Rivets and leather that fly off, and out of the picture. */
function Debris({ layout, clock, id }: { layout: FaceLayout; clock: SharedValue<number>; id: string }) {
  const { span, deep, k } = layout;
  const ways = useMemo(
    () =>
      BITS.map(([x, y, r]): Key[] => [
        { at: HIT - 1, o: 0 },
        { at: HIT, o: 1, x: x * 30, y: 30 * k, ease: "burst" },
        { at: HIT + 420, x: x * span * 0.62, y: y * deep, r, s: 1.3 },
        { at: HIT + 421, o: 0 },
      ]),
    [layout],
  );
  return (
    <>
      {ways.map((way, n) => (
        <Part key={n} clock={clock} keys={way} style={[styles.point, { left: span / 2, top: 0 }]}>
          <Bit k={k * (1 + (n % 3) * 0.3)} n={n} id={id} />
        </Part>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  layer: { position: "absolute" },
  front: { zIndex: 2 },
  point: { position: "absolute", width: 0, height: 0 },
});
