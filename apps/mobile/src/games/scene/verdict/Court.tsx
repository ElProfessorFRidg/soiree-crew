import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn, ReduceMotion, useAnimatedStyle, useDerivedValue, useSharedValue, withSpring, type SharedValue } from "react-native-reanimated";
import { spring } from "@crew/design-tokens";
import { bigWords } from "../bigWords";
import { Block } from "../Block";
import { play, run, useIdle } from "../clock";
import { personTones } from "../colours";
import { bake, poseAt, type Key } from "../keys";
import { fitSize } from "../metrics";
import { Part } from "../Part";
import type { Scene } from "../useScene";
import { useClock } from "../useClock";
import { Words } from "../Words";
import { DISH, DOWN, leanOf, pileHeight, weightAt, type VerdictLayout } from "./layout";
import { ASKS, BLOW, closes, comesUp, givesUp, HIT, jolts, jumps, MAKES_WAY, NO, raised, RISE, SETTLES, SHAKES_HEAD, SHOUTED, spreads, STANDS_UP, strikes, SWAY, SWAYS, THROW, thrown, tips } from "./steps";
import { Beam, Chains, Gavel, HEAD, Iron, Minus, Question, REACH, Stand, Tally } from "./VerdictArt";

const REST: readonly Key[] = [{ at: 0 }];
const DISC = 300;

export type Outcome = 0 | 1 | "tie" | "none";
interface Person {
  id: string;
  name: string;
}

interface Props {
  scene: Scene;
  layout: VerdictLayout;
  pair: readonly [Person, Person];
  votes: readonly [number, number];
  /** Votes still to come. */
  left: number;
  prompt: string;
  question: string;
  /** What the gavel says, once it is down. */
  outcome: Outcome | null;
  words: string;
  /** The first question of the game finds everything in place. */
  first: boolean;
  /** A tap with every vote in: which pan, and how many times that happened. */
  refused: { side: 0 | 1; n: number };
  onVote: (side: 0 | 1) => void;
  onTakeBack: (side: 0 | 1) => void;
  voteLabel: (side: 0 | 1) => string;
  takeBackLabel: (side: 0 | 1) => string;
}

/** One question: two people on the scales, the votes that weigh on them, the gavel. Mounted again at each question. */
export function Court({ scene, layout, pair, votes, left, prompt, question, outcome, words, first, refused, onVote, onTakeBack, voteLabel, takeBackLabel }: Props) {
  const { frame, calm, still, reduce } = scene;
  const { width, height, base, room } = frame;
  const { k, pivot, arm, foot, chain, after } = layout;
  const lost = outcome === 0 || outcome === 1 ? outcome : null;
  const enter = useClock(RISE.length, calm || first);

  // --- the blow. A verdict that was already there when this was mounted is simply there.
  const [struck] = useState(outcome !== null);
  const blow = useSharedValue(struck ? BLOW.length : 0);
  useLayoutEffect(() => {
    if (outcome === null || struck) return;
    if (calm) blow.value = BLOW.length;
    else run(blow, BLOW.length);
  }, [outcome]);

  // --- the beam: a spring for each vote, then what the gavel adds
  const lean = leanOf(votes);
  const tilt = useSharedValue(lean);
  useEffect(() => {
    if (outcome !== null) return;
    if (calm) tilt.value = lean;
    else tilt.value = withSpring(lean, { ...spring.swing, reduceMotion: ReduceMotion.Never });
  }, [lean]);
  const nudge = useSharedValue(SWAY);
  useIdle(nudge, !still && outcome === null && votes[0] + votes[1] === 0, { length: SWAY, first: 2_600, every: 5_200, times: 3 });
  const target = lost === null ? 0 : (lost ? DOWN : -DOWN) - lean;
  const tracks = useMemo(() => ({ enter: bake(SETTLES), sway: bake(SWAYS), blow: bake(lost === null ? REST : tips(target)) }), [lost, target]);
  const angle = useDerivedValue(() => tilt.value + poseAt(tracks.enter, enter.value).r + poseAt(tracks.sway, nudge.value).r + poseAt(tracks.blow, blow.value).r, [tracks]);
  const turned = useAnimatedStyle(() => ({ transform: [{ rotate: `${angle.value}deg` }] }));

  const no = useSharedValue(NO);
  useEffect(() => {
    if (refused.n > 0 && !reduce) run(no, NO);
  }, [refused.n]);

  const stand = outcome === "none" ? after.none : outcome === "tie" ? after.two : after.alone;
  const goes = useMemo(() => (outcome === null ? REST : raised(stand.up, stand.size)), [outcome === null, stand]);
  const rises = useMemo(() => comesUp(room), [room]);
  const jolt = useMemo(() => (outcome === "tie" || outcome === "none" ? jolts(outcome === "tie" ? k : k * 0.5) : REST), [outcome, k]);

  const tones = [personTones(pair[0].id), personTones(pair[1].id)] as const;
  const colours = [tones[0].wall, tones[0].band === tones[1].band ? tones[1].deep : tones[1].wall] as const;
  const sides = useMemo(() => [closes(-pivot.x - 6), closes(width - pivot.x + 6)] as const, [pivot.x, width]);
  const box = outcome === null ? null : stand.shout;
  const shout = useMemo(() => (box ? bigWords(words, box.width, box.height, 120 * Math.max(1, k), 2) : null), [box, words, k]);

  const impact = lost === null ? pivot : { x: pivot.x + (lost ? 1 : -1) * arm * 0.9, y: pivot.y + chain * 0.8 };
  const far = Math.hypot(Math.max(impact.x, width - impact.x), Math.max(impact.y, height - impact.y)) + 6;
  const wave = useMemo(() => spreads(far / DISC), [far]);
  const waiting = Math.min(32 * k, foot.height * 0.44, (foot.half * 2 - 44) / Math.max(1, left + votes[0] + votes[1]) / 1.14);
  const line = foot.top + foot.height - 12;
  const middle = useMemo(() => givesUp(k), [k]);
  return (
    <View style={StyleSheet.absoluteFill}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        <Animated.View entering={calm && !first ? FadeIn.duration(150) : undefined} style={StyleSheet.absoluteFill}>
          <Part clock={enter} keys={sides[0]} style={{ left: 0, top: 0, width: pivot.x, height }}>
            <View style={[styles.fill, { backgroundColor: colours[0] }]} />
          </Part>
          <Part clock={enter} keys={sides[1]} style={{ left: pivot.x, top: 0, width: width - pivot.x, height }}>
            <View style={[styles.fill, { backgroundColor: colours[1] }]} />
          </Part>
          {lost === null ? null : (
            <View style={[styles.point, { left: impact.x, top: impact.y }]}>
              <Part clock={blow} keys={wave} style={styles.point}>
                <View style={[styles.disc, { backgroundColor: colours[lost] }]} />
              </Part>
            </View>
          )}
          <Part clock={enter} keys={ASKS} style={[styles.point, { left: layout.question.x, top: layout.question.y }]}>
            <Part clock={blow} keys={outcome === null ? REST : MAKES_WAY} style={styles.point}>
              <Question box={layout.question} prompt={prompt} text={question} />
            </Part>
          </Part>
          <Part clock={enter} keys={rises} style={styles.origin}>
            <Part clock={blow} keys={goes} style={[styles.point, { left: pivot.x, top: stand.from }]}>
              <View style={[styles.point, { left: -pivot.x, top: -stand.from }]}>
              <Stand layout={layout} width={width} base={base} />
              {Array.from({ length: outcome === null ? left : 0 }, (_, i) => (
                <View key={i} style={[styles.point, { left: pivot.x + (i - (left - 1) / 2) * waiting * 1.14, top: line }]}>
                  <Iron size={waiting} />
                </View>
              ))}
              <Part clock={blow} keys={jolt} style={styles.origin}>
                {([0, 1] as const).map((side) => (
                  <Pan
                    key={side}
                    layout={layout}
                    side={side}
                    person={pair[side]}
                    votes={votes[side]}
                    angle={angle}
                    blow={blow}
                    no={no}
                    refuses={refused.n > 0 && refused.side === side}
                    light={lost !== null && lost !== side}
                    hit={lost === side}
                    calm={calm}
                    from={{ x: 0, y: line - pivot.y }}
                  />
                ))}
                <Animated.View style={[styles.point, { left: pivot.x, top: pivot.y }, turned]}>
                  <Beam k={k} arm={arm} />
                </Animated.View>
              </Part>
              {outcome === "tie" ? (
                <View style={[styles.point, { left: pivot.x + REACH * 0.8 * k, top: pivot.y - (19 + 66 * 0.8) * k }]}>
                  <Part clock={blow} keys={middle} style={styles.point}>
                    <Gavel k={0.8 * k} side={1} />
                  </Part>
                </View>
              ) : null}
              </View>
            </Part>
          </Part>
          {shout && box ? (
            <View style={[styles.point, { left: box.x + box.width / 2, top: box.y + box.height / 2 }]}>
              <Part clock={blow} keys={SHOUTED} style={styles.point}>
                <View style={[styles.at, { left: -box.width / 2, top: -(shout.lines.length * shout.pitch) / 2 - shout.size * 0.06 }]}>
                  <Words words={shout} width={box.width} />
                </View>
              </Part>
            </View>
          ) : null}
        </Animated.View>
        {([0, 1] as const).map((side) =>
          outcome === null && votes[side] > 0 ? (
            <Animated.View key={side} entering={calm ? undefined : FadeIn.duration(120)} style={[styles.point, { left: layout.minus[side].x, top: layout.minus[side].y }]}>
              <Part clock={no} keys={refused.n > 0 ? STANDS_UP : REST} style={styles.point}>
                <Minus />
              </Part>
            </Animated.View>
          ) : null,
        )}
      </View>
      {outcome === null
        ? ([0, 1] as const).map((side) => {
            const area = layout.touch[side];
            return <Pressable key={side} accessibilityRole="button" accessibilityLabel={voteLabel(side)} onPress={() => onVote(side)} style={[styles.at, { left: area.x, top: area.y, width: area.width, height: area.height }]} />;
          })
        : null}
      {outcome === null
        ? ([0, 1] as const).map((side) =>
            votes[side] > 0 ? (
              <Pressable key={side} accessibilityRole="button" accessibilityLabel={takeBackLabel(side)} onPress={() => onTakeBack(side)} style={[styles.at, { left: layout.minus[side].x - 30, top: layout.minus[side].y - 28, width: 60, height: 56 }]} />
            ) : null,
          )
        : null}
    </View>
  );
}

interface PanProps {
  layout: VerdictLayout;
  side: 0 | 1;
  person: Person;
  votes: number;
  angle: SharedValue<number>;
  blow: SharedValue<number>;
  no: SharedValue<number>;
  refuses: boolean;
  /** On the side that goes up. */
  light: boolean;
  /** Under the gavel. */
  hit: boolean;
  calm: boolean;
  /** Where the votes come from, from the pivot. */
  from: { x: number; y: number };
}

function Pan({ layout, side, person, votes, angle, blow, no, refuses, light, hit, calm, from }: PanProps) {
  const { k, pivot, arm, chain, board, iron } = layout;
  const way = side ? 1 : -1;
  // The votes that were there when this was mounted did not fly.
  const [already] = useState(votes);
  const most = useRef(already);
  most.current = Math.max(Math.min(most.current, votes), 0);
  const hangs = useAnimatedStyle(() => {
    const a = (angle.value * Math.PI) / 180;
    return { transform: [{ translateX: way * arm * Math.cos(a) }, { translateY: way * arm * Math.sin(a) }] };
  }, [arm, way]);
  const size = fitSize(person.name, "numeral", Math.min(62 * k, board.height * 0.76), board.width - 28 * k);
  const top = pileHeight(iron, votes);
  const g = Math.min(0.9 * k, (chain - top + 34 * k) / HEAD);
  const falls = useMemo(() => strikes(way, g), [way, g]);
  return (
    <Animated.View style={[styles.point, { left: pivot.x, top: pivot.y }, hit && styles.front, hangs]}>
      <Part clock={no} keys={refuses ? SHAKES_HEAD : REST} style={styles.point}>
        <Chains layout={layout} />
        {Array.from({ length: votes }, (_, i) => {
          const at = weightAt(iron, i, votes);
          return (
            <View key={i} style={[styles.point, { left: at.x, top: chain - 1 + at.y }]}>
              <Vote size={iron.size} k={k} side={way} i={i} from={i < most.current || calm ? null : { x: from.x - way * arm - at.x, y: from.y - chain - at.y }} blow={light ? blow : null} />
            </View>
          );
        })}
        <View style={[styles.at, { left: -board.width / 2, top: chain - 2 }]}>
          <Block id={person.id} name={person.name} width={board.width} height={board.height} size={size} />
        </View>
        {votes > 0 ? (
          <View style={[styles.point, { top: chain + board.height + DISH * k * 0.3 }]}>
            <Tally count={votes} k={k} />
          </View>
        ) : null}
        {hit ? (
          <View style={[styles.point, { left: way * REACH * g, top: chain - 1 - top - 66 * g }]}>
            <Part clock={blow} keys={falls} style={styles.point}>
              <Gavel k={g} side={way} />
            </Part>
          </View>
        ) : null}
      </Part>
    </Animated.View>
  );
}

/** One weight, thrown from the foot of the scales. */
function Vote({ size, k, side, i, from, blow }: { size: number; k: number; side: 1 | -1; i: number; from: { x: number; y: number } | null; blow: SharedValue<number> | null }) {
  const own = useSharedValue(0);
  const [start] = useState(from);
  useEffect(() => {
    if (start) play(own, THROW, false);
  }, []);
  const flies = useMemo(() => (start ? thrown(start.x, start.y, side, k) : REST), [start, side, k]);
  const leaps = useMemo(() => (blow ? jumps(i, side === 1 ? 1 : -1, k) : REST), [blow, i, side, k]);
  return (
    <Part clock={blow ?? own} keys={blow ? leaps : flies} style={styles.point}>
      <Iron size={size} />
    </Part>
  );
}

const styles = StyleSheet.create({
  point: { position: "absolute", width: 0, height: 0 },
  origin: { position: "absolute", left: 0, top: 0, width: 0, height: 0 },
  at: { position: "absolute" },
  fill: { flex: 1 },
  front: { zIndex: 2 },
  disc: { position: "absolute", left: -DISC, top: -DISC, width: 2 * DISC, height: 2 * DISC, borderRadius: DISC },
});
