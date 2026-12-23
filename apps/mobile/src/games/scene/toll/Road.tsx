import { useEffect, useLayoutEffect, useMemo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue, type SharedValue } from "react-native-reanimated";
import { scaled } from "@crew/design-tokens";
import type { PlayingCard, TollResult } from "@crew/games";
import { bigWords } from "../bigWords";
import { play, run, useIdle } from "../clock";
import { DANGER, paint, personTones } from "../colours";
import { all, picture, pictureAt, Shout, T } from "../draw";
import type { Key } from "../keys";
import { LEAVE } from "../leave";
import { fitSize } from "../metrics";
import { Part } from "../Part";
import type { Scene } from "../useScene";
import { Words } from "../Words";
import { askLines, type TollLayout } from "./layout";
import { AWAY, COME, PASS, SMASH, TURN, verdictOf, type Came } from "./steps";
import { Beam, Boom, Booth, Broken, Burst, Car, CardSign, Dice, Flag, Land, Lane, Light, RATIO, Shadow } from "./TollArt";

const GREEN = "#8FE3B4";
const REST: readonly Key[] = [{ at: 0 }];
const OPEN: readonly Key[] = [
  { at: 0, r: 0 },
  { at: PASS.boom, r: 0, ease: "out" },
  { at: PASS.boom + 130, r: 108, ease: "inOut" },
  { at: PASS.boom + 190, r: 98 },
];
/** It starts to lift: everybody thinks it is won. */
const TEASE: readonly Key[] = [
  { at: 0, r: 0 },
  { at: SMASH.lift, r: 0, ease: "out" },
  { at: SMASH.lift + 125, r: 40 },
  { at: SMASH.hit - 50, r: 44, ease: "fall" },
  { at: SMASH.hit - 1, r: 4 },
  { at: SMASH.hit, o: 0 },
];
const at = (ms: number): readonly Key[] => [{ at: 0, o: 0 }, { at: ms - 1, o: 0 }, { at: ms, o: 1 }];
const until = (ms: number): readonly Key[] => [{ at: 0, o: 1 }, { at: ms - 1, o: 1 }, { at: ms, o: 0 }];
const word = (ms: number): readonly Key[] => [{ at: ms, s: 1.5, o: 0 }, { at: ms + 30, s: 1.4, o: 1, ease: "slam" }, { at: ms + 200, s: 1 }];
const SEEN = at(SMASH.hit);
const GONE = until(SMASH.hit);
const GREEN_AT = at(PASS.tick);
const WORD = { hit: word(PASS.word), miss: word(SMASH.word), road: word(AWAY.word), barrier: word(AWAY.word) } as const;
const ASKED: readonly Key[] = [{ at: 0, o: 1 }, { at: 160, o: 1 }, { at: 230, o: 0 }];
const ASK_COMES: readonly Key[] = [{ at: 400, y: 8, o: 0, ease: "out" }, { at: 530, y: 0, o: 1 }];
const BACK_TURNS: readonly Key[] = [{ at: TURN.back, sx: 1, ease: "in" }, { at: TURN.half, sx: 0 }, { at: TURN.half + 1, o: 0 }];
const FACE_TURNS: readonly Key[] = [{ at: TURN.half - 1, sx: 0, o: 0 }, { at: TURN.half, o: 1, ease: "out" }, { at: 300, sx: 1.06, ease: "inOut" }, { at: TURN.face, sx: 1 }];
const SHAKE: readonly Key[] = [{ at: SMASH.hit, y: 0 }, { at: SMASH.hit + 45, y: 9 }, { at: SMASH.hit + 90, y: -5 }, { at: SMASH.hit + 150, y: 0 }];
const BURST: readonly Key[] = [
  { at: SMASH.hit - 1, s: 0.02, o: 0 },
  { at: SMASH.hit, s: 0.2, o: 1, ease: "burst" },
  { at: SMASH.hit + 130, s: 1.1, ease: "inOut" },
  { at: SMASH.hit + 220, s: 1 },
];
const swing = (from: number): Key[] => [0, 24, -14, 16, -8, 3, 0].map((r, i) => ({ at: from + i * 100, r, ease: "inOut" }));
const SWING = { come: swing(20), go: swing(PASS.boom + 90) } as const;
/** The posts and the dashes go by, `count` times, or come back. */
function rolling(from: number, count: number, back = false): Key[] {
  const [a, b] = back ? [RATIO, 1] : [1, RATIO];
  const loops = Array.from({ length: count }, (_, i): Key[] => [{ at: from + i * 140, s: a }, { at: from + (i + 1) * 140 - 1, s: b }]).flat();
  return [{ at: 0, s: 1 }, ...loops, { at: from + count * 140, s: 1 }];
}
const ROLL = { forth: rolling(0, 4), back: rolling(0, 3, true), away: [{ at: AWAY.go - 1, s: 1 }, ...rolling(AWAY.go, 3).slice(1)] } as const;
const GATE = {
  comes: [{ at: 0, s: 0.05, o: 0 }, { at: 150, s: 0.06, o: 1, ease: "out" }, { at: 560, s: 1 }],
  returns: [{ at: 0, s: 3.2, o: 0 }, { at: 60, s: 3, o: 1, ease: "out" }, { at: 460, s: 1 }],
  passes: [{ at: 0, s: 1, ease: "in" }, { at: 330, s: 3.4 }, { at: 331, o: 0 }],
  shrinks: [{ at: 0, s: 1, ease: "in" }, { at: 300, s: 0.05 }, { at: 301, o: 0 }],
  behind: [{ at: 0, s: 1 }, { at: AWAY.go, s: 1, ease: "in" }, { at: AWAY.go + 330, s: 3.6 }, { at: AWAY.go + 331, o: 0 }],
} as const satisfies Record<string, readonly Key[]>;
const FLAG: readonly Key[] = [{ at: AWAY.flags, y: -30, o: 0, ease: "fall" }, { at: AWAY.flags + 40, o: 1, ease: "fall" }, { at: AWAY.flags + 160, y: 0 }];

interface Props {
  scene: Scene;
  layout: TollLayout;
  driver: { id: string; name: string };
  /** What the number plate says. */
  plate: string;
  checkpoint: number;
  /** The card everybody sees, and what is written on any of them. */
  known: PlayingCard;
  letter: (card: PlayingCard) => string;
  came: Came;
  before: TollResult | null;
  result: TollResult | null;
  /** The boom has come down: the ground says so. */
  danger: boolean;
  lamps: string;
  question: string;
  shout: { main: string; under: string | null };
  names: { customs: string; booth: (n: number) => string };
}

/** One stop at one gate: how the car got there, then what the boom does to it. Mounted again at each gate. */
export function Road({ scene, layout, driver, plate, checkpoint, known, letter, came, before, result, danger, lamps, question, shout, names }: Props) {
  const { frame, calm, reduce, still } = scene;
  const { width, height } = frame;
  const { k, u, far, ground, lifted, sign, beam } = layout;
  const verdict = result ? verdictOf(result) : null;
  const enter = useSharedValue<number>(calm || came === "start" ? COME.length : 0);
  useEffect(() => {
    if (came !== "start") play(enter, COME.length, calm);
  }, []);
  const clock = useSharedValue(0);
  useLayoutEffect(() => {
    if (!result) return;
    if (calm) clock.value = SMASH.length;
    else run(clock, SMASH.length);
  }, [result]);
  const engine = useSharedValue(ENGINE);
  useIdle(engine, !result && !still, { length: ENGINE, first: 1_800, every: 3_600, times: 3 });

  const keys = useMemo(() => {
    const away: Key[] = [
      { at: AWAY.go, y: 0, s: 1, ease: "inOut" },
      { at: AWAY.go + 90, y: 6, s: 1.02, ease: "lift" },
      { at: AWAY.go + 420, y: (far.y - ground) * 0.42, s: 0.58 },
    ];
    return {
      come: {
        start: REST,
        next: [{ at: 0, y: -24 * k, s: 0.95, ease: "inOut" }, { at: 300, y: -34 * k, s: 0.93, ease: "inOut" }, { at: 620, y: 0, s: 1 }],
        back: [{ at: 0, y: -lifted, sx: 1.04, sy: 0.94, ease: "inOut" }, { at: 300, y: 8, s: 1, ease: "inOut" }, { at: 440, y: 0 }],
        driver: [{ at: 0, y: 260 * k, ease: "out" }, { at: 420, y: -8, ease: "inOut" }, { at: 540, y: 0 }],
      } satisfies Record<Came, readonly Key[]>,
      go: {
        hit: [{ at: PASS.boom + 80, y: 0, ease: "inOut" }, { at: 620, y: -24 * k, s: 0.95 }],
        miss: [{ at: SMASH.lift, y: 0, ease: "inOut" }, { at: SMASH.lift + 60, y: 3, ease: "in" }, { at: SMASH.hit, y: -lifted - 20 * k, s: 0.95 }],
        road: away,
        barrier: away,
      } satisfies Record<string, readonly Key[]>,
      squash: [
        { at: SMASH.hit - 1, o: 0 },
        { at: SMASH.hit, o: 1, sx: 1.12, sy: 0.72, ease: "out" },
        { at: SMASH.hit + 130, sx: 0.96, sy: 1.08, ease: "inOut" },
        { at: SMASH.hit + 210, sx: 1.02, sy: 0.97, ease: "inOut" },
        { at: SMASH.hit + 290, s: 1 },
      ] satisfies Key[],
      slide: [{ at: 0, x: sign.next - sign.known, ease: "flip" }, { at: 280, x: 0 }] satisfies Key[],
      drop: [{ at: 0, r: 0, ease: "in" }, { at: 120, r: 26, ease: "fall" }, { at: 460, y: height, r: 70 }, { at: 461, o: 0 }] satisfies Key[],
      hang: [{ at: 260, y: -sign.y - sign.height, ease: "out" }, { at: 470, y: 5, ease: "inOut" }, { at: 540, y: 0 }] satisfies Key[],
    };
  }, [layout, height]);

  const tones = personTones(driver.id);
  const customs = checkpoint === 1;
  const gate = (n: number, arm: ReactNode, light: ReactNode) => (
    <View style={{ left: -far.x, top: -far.y }}>
      <View style={[styles.point, { left: layout.boom.x, top: layout.boom.y }]}>{arm}</View>
      <View style={[styles.point, { left: layout.booth.x, top: layout.booth.y }]}>
        <Booth u={u} height={layout.booth.height} customs={n === 1} label={n === 1 ? names.customs : names.booth(n + 1)} />
      </View>
      <View style={[styles.point, { left: layout.boom.x, top: layout.lamp }]}>{light}</View>
    </View>
  );
  const boomOf = (n: number) => <Boom length={layout.boom.length} u={u} customs={n === 1} label={names.customs} />;
  const place = { left: far.x, top: far.y };
  const passed = before && came === "next" && !calm ? before.checkpoint : null;
  const left = before && came === "back" && !calm ? before.checkpoint : null;
  const fades = reduce ? FadeIn.duration(150) : undefined;
  const moving = came !== "start";
  // Nothing goes over the header: neither a boom that opens nor the next sign on its way down.
  return (
    <View style={[styles.under, { top: beam.y - 3 }]}>
      <Part clock={clock} keys={verdict === "miss" ? SHAKE : REST} style={[styles.origin, { top: 3 - beam.y }]}>
        <Animated.View key={danger ? "danger" : "land"} entering={calm || danger ? undefined : FadeIn.duration(scaled(came === "driver" ? 220 : 1))} style={styles.origin}>
          <Land layout={layout} width={width} height={height} colour={danger ? DANGER.deep : tones.floor} />
        </Animated.View>
        <Part clock={enter} keys={came === "back" ? ROLL.back : moving ? ROLL.forth : REST} style={[styles.point, place]}>
          <Part clock={clock} keys={verdict === "road" || verdict === "barrier" ? ROLL.away : REST} style={styles.point}>
            <Lane depth={height - far.y} />
          </Part>
        </Part>

        {passed !== null || left !== null ? (
          <Part clock={enter} keys={passed !== null ? GATE.passes : GATE.shrinks} style={[styles.point, place]}>
            {gate(passed ?? left ?? 0, passed === null ? null : <View style={styles.open}>{boomOf(passed)}</View>, <Light u={u} open={passed !== null} />)}
          </Part>
        ) : null}
        <Part clock={enter} keys={came === "back" ? GATE.returns : moving ? GATE.comes : REST} style={[styles.point, place]}>
          <Part clock={clock} keys={verdict === "road" ? GATE.behind : REST} style={styles.point}>
            {gate(
              checkpoint,
              <Part clock={clock} keys={verdict === null ? REST : verdict === "miss" ? TEASE : OPEN} style={styles.point}>
                {boomOf(checkpoint)}
              </Part>,
              <>
                <Light u={u} open={false} />
                {verdict && verdict !== "miss" ? (
                  <Part clock={clock} keys={GREEN_AT} style={styles.point}>
                    <Light u={u} open />
                  </Part>
                ) : null}
              </>,
            )}
          </Part>
        </Part>
        {verdict === "road"
          ? ([1, -1] as const).map((side) => (
              <Part key={side} clock={clock} keys={FLAG} style={[styles.point, { left: far.x - side * Math.min(155 * k, width / 2 - 40), top: layout.booth.y + 6 }]}>
                <Flag u={u} side={side} />
              </Part>
            ))
          : null}

        {verdict === "miss" ? (
          <Animated.View exiting={calm ? undefined : LEAVE.shrink} style={[styles.point, { left: far.x, top: layout.burst.y }]}>
            <Part clock={clock} keys={BURST} style={styles.point}>
              <Burst k={k} tall={layout.burst.tall} />
            </Part>
          </Animated.View>
        ) : null}
        <Part clock={enter} keys={keys.come[came]} style={[styles.point, { left: far.x, top: ground }]}>
          <Part clock={clock} keys={verdict ? keys.go[verdict] : REST} style={styles.point}>
            <Part clock={clock} keys={verdict === "miss" ? GONE : REST} style={styles.point}>
              <Shadow k={k} />
              <Running clock={engine}>
                <Car k={k} id={driver.id} name={driver.name} plate={plate} />
                <Part clock={enter} keys={moving ? SWING.come : REST} style={[styles.point, { top: -152 * k }]}>
                  <Part clock={clock} keys={verdict ? SWING.go : REST} style={styles.point}>
                    <Dice k={k} />
                  </Part>
                </Part>
              </Running>
            </Part>
          </Part>
          {verdict === "miss" ? (
            <View style={[styles.point, { top: -lifted }]}>
              <Part clock={clock} keys={keys.squash} style={styles.point}>
                <Shadow k={k} />
                <Car k={k} id={driver.id} name={driver.name} plate={null} crushed />
              </Part>
            </View>
          ) : null}
        </Part>
        {verdict === "miss" ? (
          <Animated.View exiting={calm ? undefined : LEAVE.fall} style={styles.origin}>
            <Part clock={clock} keys={SEEN} style={styles.origin}>
              <Broken layout={layout} width={width} height={height} customs={customs} />
            </Part>
          </Animated.View>
        ) : null}

        {layout.board > 0 ? <View style={[styles.board, { width: layout.board, height, backgroundColor: danger ? DANGER.wall : tones.wall }]} /> : null}
        <Part clock={enter} keys={moving ? ASK_COMES : REST} style={{ left: layout.words.x, top: layout.words.y }}>
          <Part clock={clock} keys={verdict ? ASKED : REST}>
            <Question text={question} layout={layout} />
          </Part>
        </Part>
        {verdict ? (
          <Animated.View entering={fades} exiting={calm ? undefined : FadeOut.duration(80)} style={[styles.layer, { left: layout.shout.x, top: layout.shout.y }]}>
            <Part clock={clock} keys={WORD[verdict]}>
              <Verdict {...shout} width={layout.shout.width} height={layout.shout.height} fill={verdict === "hit" ? GREEN : paint.cream} />
            </Part>
          </Animated.View>
        ) : null}

        {before && moving && !calm ? (
          <Part clock={enter} keys={keys.drop} style={{ left: sign.known, top: sign.y, width: sign.width, height: sign.height }}>
            <CardSign card={before.from} letter={letter(before.from)} width={sign.width} height={sign.height} />
          </Part>
        ) : null}
        <Part clock={enter} keys={before && moving ? keys.slide : REST} style={{ left: sign.known, top: sign.y, width: sign.width, height: sign.height }}>
          <CardSign card={known} letter={letter(known)} width={sign.width} height={sign.height} />
        </Part>
        <Part clock={enter} keys={before && moving ? keys.hang : REST} style={{ left: sign.next, top: sign.y, width: sign.width, height: sign.height }}>
          <Part clock={clock} keys={result ? BACK_TURNS : REST} style={{ width: sign.width, height: sign.height }}>
            <CardSign card={null} letter="" width={sign.width} height={sign.height} />
          </Part>
          {result ? (
            <Part clock={clock} keys={FACE_TURNS} style={{ width: sign.width, height: sign.height }}>
              <CardSign card={result.drawn} letter={letter(result.drawn)} width={sign.width} height={sign.height} />
            </Part>
          ) : null}
        </Part>
        <View style={[styles.layer, { left: beam.x, top: beam.y }]}>
          <Beam width={beam.width} height={beam.height} drop={height - beam.y} lamps={lamps} customs={names.customs} />
        </View>
      </Part>
    </View>
  );
}

const ENGINE = 1_100;
/** While the table thinks the engine turns over, then rests. */
function Running({ clock, children }: { clock: SharedValue<number>; children: ReactNode }) {
  const style = useAnimatedStyle(() => {
    const t = clock.value / ENGINE;
    return { transform: [{ translateY: -Math.abs(Math.sin(t * Math.PI * 7)) * (1 - t) * 3 }] };
  });
  return <Animated.View style={[styles.point, style]}>{children}</Animated.View>;
}

function Question({ text, layout }: { text: string; layout: TollLayout }) {
  const { words } = layout;
  const { size, lines, pitch, top } = useMemo(() => askLines(text, words), [text, words]);
  return picture(words.width, words.height, null, ...lines.map((line, i) => T(words.width / 2, top + i * pitch, line, "title", size, paint.cream, "middle")));
}

/** One word, or a sentence, and what it means for the road under it. */
function Verdict({ main, under, width, height, fill }: { main: string; under: string | null; width: number; height: number; fill: string }) {
  if (!under) {
    const words = bigWords(main, width - 20, height * 1.1, height * 0.86, 2);
    return (
      <View style={{ width, height, justifyContent: "center" }}>
        <Words words={words} width={width} fill={fill} />
      </View>
    );
  }
  const size = fitSize(main, "numeral", height * 0.66, width - 20);
  const small = fitSize(under, "numeral", Math.max(20, height * 0.33), width - 16);
  return pictureAt(1, [0, 0, width, height * 1.1], all(Shout(width / 2, size * 0.8, main, size, fill), Shout(width / 2, height * 0.98, under, small, fill)));
}

const styles = StyleSheet.create({
  layer: { position: "absolute" },
  origin: { position: "absolute", left: 0, top: 0 },
  under: { position: "absolute", left: 0, right: 0, bottom: 0, overflow: "hidden" },
  board: { position: "absolute", left: 0, top: 0, borderRightWidth: 5, borderRightColor: paint.ink },
  point: { position: "absolute", width: 0, height: 0 },
  open: { position: "absolute", width: 0, height: 0, transform: [{ rotate: "98deg" }] },
});
