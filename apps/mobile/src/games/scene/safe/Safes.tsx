import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useDerivedValue, useSharedValue, withDelay, withTiming, type SharedValue } from "react-native-reanimated";
import { scaled } from "@crew/design-tokens";
import { haptic } from "@/motion/haptics";
import { bigWords } from "../bigWords";
import { play, run, useIdle } from "../clock";
import { paint, TABLE } from "../colours";
import { bezier, CURVES } from "../curves";
import { bake, poseAt, type Key } from "../keys";
import { pushedOff } from "../leave";
import { Part } from "../Part";
import { Lines } from "../secret/Lines";
import { sentence, type Sentence } from "../sentence";
import { useClock } from "../useClock";
import { useRoundTimer } from "../useRoundTimer";
import type { Scene } from "../useScene";
import { useTimers } from "../useTimers";
import { Words } from "../Words";
import { boxDoor, Body, BoxBody, BoxCard, BoxDoor, Card, DoorBack, DoorFace, Hub, Insect, Needle, Ring, SmallDial, Steel, Wheel, Wings } from "./SafeArt";
import type { DialLayout, LookLayout, ResultLayout, SafeSize, WallLayout } from "./layout";
import { AJAR, beatenFrom, beats, comesUp, DROP, drops, flies, flutters, forward, paperFalls, pops, pressed, RING, RINGS, ROLL, rolls, SLAM, SLAMS, slams, spun, SWING, TOLD, TRIES, TRY, twoBeats, WALL, wallFalls, WINGS, type Blow } from "./steps";

const REST: readonly Key[] = [{ at: 0 }];

export interface Person {
  id: string;
  name: string;
}
export interface SecretCard {
  top: string;
  word: string;
  foot?: string;
}

/** Opens on its left edge, towards whoever looks. Past its edge it shows its back. */
function Hinge({ angle, width, height, back, children }: { angle: SharedValue<number>; width: number; height: number; back: ReactNode; children: ReactNode }) {
  const turned = useAnimatedStyle(() => ({ transform: [{ perspective: 900 }, { rotateY: `${-angle.value}deg` }] }));
  const face = useAnimatedStyle(() => ({ opacity: angle.value > 90 ? 0 : 1 }));
  const behind = useAnimatedStyle(() => ({ opacity: angle.value > 90 ? 1 : 0 }));
  return (
    <Animated.View style={[styles.point, { top: height / 2 }, turned]}>
      <Animated.View style={[styles.at, { left: 0, top: -height / 2, width, height }, behind]}>{back}</Animated.View>
      <Animated.View style={[styles.at, { left: 0, top: -height / 2, width, height }, face]}>{children}</Animated.View>
    </Animated.View>
  );
}

/** What is on the front of a door. */
function Front({ id, size, turn, tried }: { id: string; size: SafeSize; turn: SharedValue<number>; tried?: SharedValue<number> }) {
  const { door, wheel, dial, k } = size;
  const track = useMemo(() => bake(TRIES), []);
  const turned = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value + (tried ? poseAt(track, tried.value).r : 0)}deg` }] }), [track, turn, tried]);
  const dialled = useAnimatedStyle(() => ({ transform: [{ rotate: `${-turn.value * 1.6 - (tried ? poseAt(track, tried.value).r * 2 : 0)}deg` }] }), [track, turn, tried]);
  return (
    <>
      <DoorFace id={id} width={door.width} height={door.height} k={k} />
      {dial ? (
        <Animated.View style={[styles.point, { left: dial.x, top: dial.y }, dialled]}>
          <SmallDial id={id} r={dial.r} />
        </Animated.View>
      ) : null}
      <Animated.View style={[styles.point, { left: wheel.x, top: wheel.y }, turned]}>
        <Wheel id={id} r={wheel.r} />
      </Animated.View>
    </>
  );
}

interface LookProps {
  scene: Scene;
  layout: LookLayout;
  person: Person;
  words: Sentence;
  /** What is in there, only while its owner looks. */
  card: SecretCard | null;
  seen: boolean;
  /** Already on the table when the game starts. */
  first: boolean;
  label: string;
  press: { onPressIn: () => void; onPressOut: () => void; onPress: () => void };
}

/** Somebody's safe: a finger on the door, the door opens. Mounted again for each person. */
export function LookSafe({ scene, layout, person, words, card, seen, first, label, press }: LookProps) {
  const { frame, calm, still } = scene;
  const { safe, size, title, floor } = layout;
  const { door, hole } = size;
  const enter = useClock(DROP, calm || first);
  const angle = useSharedValue(0);
  const turn = useSharedValue(0);
  const slam = useSharedValue(SLAM);
  const tried = useSharedValue(TRY);
  const { after, cancel } = useTimers<"slam">();
  const open = card !== null;
  useIdle(tried, !still && !open && !seen, { length: TRY, first: 2_600, every: 4_400, times: 4 });
  const was = useRef(false);
  useLayoutEffect(() => {
    if (open === was.current) return;
    was.current = open;
    if (open) haptic.select();
    cancel("slam");
    if (calm) {
      angle.value = open ? AJAR : 0;
      turn.value = open ? 110 : 0;
      return;
    }
    if (open) {
      turn.value = withTiming(110, { duration: scaled(SWING.turn) });
      angle.value = withDelay(scaled(SWING.waits), withTiming(AJAR, { duration: scaled(SWING.opens), easing: (t) => { "worklet"; return bezier(t, ...CURVES.out); } }));
    } else {
      angle.value = withTiming(0, { duration: scaled(SWING.shuts), easing: (t) => { "worklet"; return bezier(t, ...CURVES.in); } });
      turn.value = withDelay(scaled(SWING.shuts), withTiming(0, { duration: scaled(260) }));
      after("slam", SWING.shuts, () => {
        haptic.heavy();
        run(slam, SLAM);
      });
    }
  }, [open]);
  const falls = useMemo(() => drops(safe.y + safe.height), [safe]);
  const foot = { left: safe.x + safe.width / 2, top: safe.y + safe.height };
  return (
    <Animated.View entering={calm && !first ? FadeIn.duration(150) : undefined} exiting={calm ? undefined : pushedOff(frame.width)} style={StyleSheet.absoluteFill}>
      {seen ? null : (
        <Animated.View exiting={FadeOut.duration(120)} style={[styles.at, { left: title.x, top: title.y + (title.height - words.height) / 2 }]} pointerEvents="none">
          <Lines words={words} width={title.width} left={frame.wide} />
        </Animated.View>
      )}
      <View style={[styles.shadow, { left: safe.x + safe.width * 0.06, top: floor + 8, width: safe.width, height: Math.max(8, frame.low ? 10 : 18) }]} pointerEvents="none" />
      <View style={[styles.point, foot]} pointerEvents="none">
        <Part clock={enter} keys={falls} style={styles.point}>
          <Part clock={slam} keys={SLAMS} style={styles.point}>
            <View style={[styles.at, { left: -safe.width / 2, top: -safe.height }]}>
              <Body id={person.id} name={person.name} size={size} />
              {card ? (
                <View style={[styles.at, { left: hole.x + size.card.x, top: hole.y + size.card.y }]}>
                  <Card width={size.card.width} height={size.card.height} {...card} />
                </View>
              ) : null}
              <View style={[styles.at, { left: door.x, top: door.y }]}>
                <Hinge angle={angle} width={door.width} height={door.height} back={<DoorBack id={person.id} width={door.width} height={door.height} k={size.k} />}>
                  <Front id={person.id} size={size} turn={turn} tried={tried} />
                </Hinge>
              </View>
            </View>
          </Part>
        </Part>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }} pressRetentionOffset={2_000} {...press} style={[styles.at, { left: safe.x, top: safe.y + size.band.height, width: safe.width, height: safe.height - size.band.height + 16 }]} />
    </Animated.View>
  );
}

interface DialProps {
  scene: Scene;
  layout: DialLayout;
  /** 0: the table chose no timer. */
  seconds: number;
  roundKey: string;
  paused: boolean;
  words: Sentence;
  label: string;
}

/** The talk: the lock of the vault turns by one mark a second. */
export function Dial({ scene, layout, seconds, roundKey, paused, words, label }: DialProps) {
  const { frame, calm, reduce, still } = scene;
  const { x, y, r } = layout;
  const left = useRoundTimer(seconds, roundKey, paused);
  const count = Math.ceil(left / 1000);
  const enter = useClock(ROLL, calm);
  const turn = useSharedValue((seconds - count) * 6);
  const nudge = useSharedValue(TRY);
  const ring = useSharedValue(RING);
  useIdle(nudge, !still && seconds === 0, { length: TRY, first: 2_400, every: 3_800, times: 5 });
  const done = seconds > 0 && left === 0;
  useEffect(() => {
    if (seconds === 0) return;
    if (!calm) turn.value = withTiming((seconds - count) * 6, { duration: scaled(150), easing: (t) => { "worklet"; return bezier(t, ...CURVES.slam); } });
    if (done && !reduce) run(ring, RING);
  }, [count, seconds]);
  const track = useMemo(() => bake(TRIES), []);
  const turned = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value + poseAt(track, nudge.value).r}deg` }] }), [track]);
  const comes = useMemo(() => rolls(frame.width * 0.9), [frame.width]);
  return (
    <Animated.View entering={calm ? FadeIn.duration(150) : undefined} exiting={calm ? undefined : pushedOff(frame.width)} style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={[styles.point, { left: x, top: y }]} {...(seconds > 0 ? { accessible: true, accessibilityRole: "progressbar" as const, accessibilityLabel: label, accessibilityValue: { min: 0, max: seconds, now: count } } : null)}>
        <Part clock={enter} keys={comes} style={styles.point}>
          <Part clock={ring} keys={RINGS} style={styles.point}>
            <Animated.View style={[styles.point, turned]}>
              <Ring r={r} rim={paint.amber} mark={paint.amberEdge} />
            </Animated.View>
            <Hub r={r} share={seconds > 0 ? count / seconds : 1} text={seconds > 0 ? String(count) : null} colour={done ? paint.vermilion : TABLE.dock} />
          </Part>
        </Part>
      </View>
      <View style={[styles.point, { left: x, top: y - r - 4 }]}>
        <Needle k={Math.max(1, frame.scale)} />
      </View>
      <View style={[styles.at, { left: layout.words.x, top: layout.words.y + (frame.wide ? (layout.words.height - words.height) / 2 : 0) }]}>
        <Lines words={words} width={layout.words.width} left={frame.wide} />
      </View>
    </Animated.View>
  );
}

const Box = memo(function Box({ person, cell, clock, keys, card, empty, bumped }: { person: Person; cell: WallLayout["cells"][number]; clock: SharedValue<number>; keys: readonly Key[]; card: string | null; empty: boolean; bumped: boolean }) {
  const { width, height } = cell;
  const door = boxDoor(width, height);
  const track = useMemo(() => bake(keys), [keys]);
  const angle = useDerivedValue(() => poseAt(track, clock.value).r, [track, clock]);
  const [cardWidth, cardHeight] = [Math.min(door.width - 14, door.height * 2.4), Math.min(door.height * 0.76, 96)];
  return (
    <Part clock={clock} keys={bumped ? pressed : REST} style={{ width, height }}>
      <BoxBody id={person.id} name={person.name} width={width} height={height} size={Math.min(cell.block.name, height * 0.4)} empty={empty} />
      {card ? (
        <View style={[styles.at, { left: (width - cardWidth) / 2, top: door.y + (door.height - cardHeight) / 2 }]}>
          <BoxCard word={card} width={cardWidth} height={cardHeight} />
        </View>
      ) : null}
      <View style={[styles.at, { left: door.x, top: door.y }]}>
        <Hinge angle={angle} width={door.width} height={door.height} back={<DoorBack id={person.id} width={door.width} height={door.height} k={0.3} />}>
          <BoxDoor id={person.id} width={door.width} height={door.height} />
        </Hinge>
      </View>
    </Part>
  );
});

interface WallProps {
  scene: Scene;
  layout: WallLayout;
  people: readonly Person[];
  held: boolean;
  onPick: (id: string) => void;
}

/** The vote: everybody's box in the vault. */
export function Wall({ scene, layout, people, held, onPick }: WallProps) {
  const { frame, calm } = scene;
  const enter = useClock(WALL, calm);
  const rises = useMemo(() => comesUp(frame.room), [frame.room]);
  const { body, cells } = layout;
  return (
    <Animated.View entering={calm ? FadeIn.duration(150) : undefined} style={StyleSheet.absoluteFill}>
      <Part clock={enter} keys={rises} style={StyleSheet.absoluteFill}>
        <View style={[styles.at, { left: body.x, top: body.y }]}>
          <Steel width={body.width} height={body.height} colour={TABLE.dock} />
        </View>
      </Part>
      {people.map((person, i) => {
        const cell = cells[i]!;
        return (
          <Pressable key={person.id} accessibilityRole="button" accessibilityLabel={person.name} accessibilityState={{ disabled: held }} disabled={held} onPress={() => onPick(person.id)} style={[styles.at, { left: cell.x, top: cell.y, width: cell.width, height: cell.height }]}>
            {({ pressed: down }) => (
              <View style={{ transform: [{ translateY: down ? 3 : 0 }] }}>
                <Part clock={enter} keys={rises} style={{ width: cell.width, height: cell.height }}>
                  <Box person={person} cell={cell} clock={enter} keys={REST} card={null} empty={false} bumped={false} />
                </Part>
              </View>
            )}
          </Pressable>
        );
      })}
    </Animated.View>
  );
}

interface PayoffProps {
  scene: Scene;
  layout: ResultLayout;
  wall: WallLayout;
  people: readonly Person[];
  accusedId: string;
  intruder: Person;
  /** The accused is the intruder. */
  hit: boolean;
  blow: Blow;
  word: string;
  /** The word is out: at once, or after the last guess. */
  told: boolean;
  top: string;
  title: string;
  sub?: string;
  /** Asked of whoever is caught, where the paper lands once it is answered. */
  question?: string;
}

/** The accusation: the wall falls, and one safe is empty. Mounted from the vote to the next round. */
export function Payoff({ scene, layout, wall, people, accusedId, intruder, hit, blow, word, told, top, title, sub, question }: PayoffProps) {
  const { frame, calm, still } = scene;
  const { safe, size, card } = layout;
  const clock = useClock(blow.length, calm);
  // --- the last guess comes on a clock of its own, seconds later
  const [first] = useState({ told, title });
  const after = useSharedValue<number>(TOLD.length);
  useLayoutEffect(() => {
    if (told && !first.told) play(after, TOLD.length, calm);
  }, [told]);
  const { after: wait } = useTimers<"wall">();
  const [walled, setWalled] = useState(!calm);
  useEffect(() => {
    if (!calm) wait("wall", blow.length, () => setWalled(false));
  }, []);
  const wings = useSharedValue(WINGS);
  useIdle(wings, !still, { length: WINGS, first: blow.length + 900, every: 2_800, times: 5 });

  const bad = people.findIndex((p) => p.id === intruder.id);
  const chosen = people.findIndex((p) => p.id === accusedId);
  const cell = wall.cells[Math.max(0, bad)]!;
  const middle = safe.x + safe.width / 2;
  const foot = safe.y + safe.height;
  const at0 = useRef({ layout }).current;
  if (!told) at0.layout = layout;
  const old = at0.layout;
  const late = told && !first.told;
  const keys = useMemo(() => {
    const step = Math.min(34, 200 / Math.max(1, people.length));
    return {
      shadow: [{ at: blow.there - 41, o: 0, s: 0.7 }, { at: blow.there - 40, o: 1, ease: "out" }, { at: blow.there + 40, s: 1 }] satisfies Key[],
      falls: wallFalls(blow.comes, frame.height - wall.body.y),
      comes: forward(blow, { x: cell.x + cell.width / 2 - middle, y: cell.y + cell.height - foot, sx: cell.width / safe.width, sy: cell.height / safe.height }),
      pops: people.map((_, i) => (hit ? REST : pops(i === chosen ? 40 : blow.wave + Math.abs(i - chosen) * step))),
      flies: flies(blow.free, frame.height * 0.7),
      spins: bake(spun(blow.free)),
      moth: flutters(blow.free + (hit ? 40 : 60)),
      beats: beats(blow.free + (hit ? 40 : 60)),
      title: slams(blow.title),
      again: slams(60),
      paper: paperFalls(late ? 20 : blow.free + (hit ? 260 : 90)),
      // The safe makes room for a longer list of people who pay.
      resized: late ? ([{ at: 0, x: old.safe.x + old.safe.width / 2 - middle, y: old.safe.y + old.safe.height - foot, sx: old.safe.width / safe.width, sy: old.safe.height / safe.height, ease: "inOut" }, { at: 160, x: 0, y: 0, sx: 1, sy: 1 }] satisfies Key[]) : REST,
    };
  }, [layout, wall, blow, late]);
  const turn = useDerivedValue(() => poseAt(keys.spins, clock.value).r, [keys]);

  const mothK = Math.min(1.5, Math.max(0.66, size.hole.height / 118));
  const inHole = { x: safe.x + safe.width / 2, y: safe.y + size.hole.y + size.hole.height * 0.52 };
  const onCard = { x: card.x + card.width - 10, y: card.y + 6 };
  const moth = told && !layout.aside ? onCard : inHole;
  const mothMoves = useMemo((): readonly Key[] => (late && !layout.aside ? [{ at: 60, x: inHole.x - onCard.x, y: inHole.y - onCard.y, ease: "inOut" }, { at: 240, x: 0, y: -14, ease: "inOut" }, { at: 330, y: 0 }] : REST), [late, layout]);
  const heading = useMemo(() => bigWords(title, layout.title.width, layout.title.height - (sub ? (frame.wide ? 28 : 34) : 0), 64 * Math.max(1, frame.scale), 2), [title, sub, layout]);
  const under = useMemo(() => (sub ? sentence(sub, "title", layout.title.width - 20, 26, 21 * Math.max(1, frame.scale), 14) : null), [sub, layout]);
  const ask = useMemo(() => {
    const { slip, floor } = layout;
    const y = frame.wide ? frame.head : floor + 12;
    const height = frame.base - y - 6;
    const words = question ? sentence(question, "title", slip.width - 16, height, 25 * Math.max(1, frame.scale), 16) : null;
    return words ? { words, x: slip.left + 8, y: y + (height - words.height) / 2, width: slip.width - 16 } : null;
  }, [question, layout]);
  const tall = heading.lines.length * heading.pitch + (under ? under.height + (frame.wide ? 5 : 12) : 0);
  return (
    <Animated.View entering={calm ? FadeIn.duration(150) : undefined} exiting={calm ? undefined : pushedOff(frame.width)} style={StyleSheet.absoluteFill} pointerEvents="none">
      {walled ? (
        <Part clock={clock} keys={keys.falls} style={StyleSheet.absoluteFill}>
          <View style={[styles.at, { left: wall.body.x, top: wall.body.y }]}>
            <Steel width={wall.body.width} height={wall.body.height} colour={TABLE.dock} />
          </View>
          {people.map((person, i) => {
            const spot = wall.cells[i]!;
            return (
              <View key={person.id} style={[styles.at, { left: spot.x, top: spot.y }]}>
                <Box person={person} cell={spot} clock={clock} keys={keys.pops[i]!} card={hit || i === bad ? null : word} empty={!hit && i === bad} bumped={i === chosen} />
              </View>
            );
          })}
        </Part>
      ) : null}
      <Part clock={clock} keys={keys.shadow} style={[styles.at, { left: safe.x + safe.width * 0.06, top: layout.floor + 4, width: safe.width, height: 12 }]}>
        <View style={[styles.shadow, { width: safe.width, height: 12 }]} />
      </Part>
      <View style={[styles.point, { left: middle, top: foot }]}>
        <Part clock={clock} keys={keys.comes} style={styles.point}>
          <Part clock={clock} keys={hit ? beatenFrom : REST} style={styles.point}>
            <Part clock={after} keys={keys.resized} style={styles.point}>
              <View style={[styles.at, { left: -safe.width / 2, top: -safe.height }]}>
                <Body id={intruder.id} name={intruder.name} size={size} />
              </View>
            </Part>
          </Part>
        </Part>
      </View>
      {told ? (
        <View style={[styles.point, { left: card.x + card.width / 2, top: card.y + card.height / 2 }]}>
          <Part clock={late ? after : clock} keys={keys.paper} style={styles.point}>
            <View style={[styles.at, { left: -card.width / 2, top: -card.height / 2 }]}>
              <Card width={card.width} height={card.height} top={top} word={word} />
            </View>
          </Part>
        </View>
      ) : null}
      <View style={[styles.point, { left: moth.x, top: moth.y }]}>
        <Part clock={after} keys={mothMoves} style={styles.point}>
          <Part clock={clock} keys={keys.moth} style={styles.point}>
            <Part clock={clock} keys={keys.beats} style={styles.point}>
              <Part clock={wings} keys={twoBeats} style={styles.point}>
                <Wings k={mothK} />
              </Part>
            </Part>
            <Insect k={mothK} />
          </Part>
        </Part>
      </View>
      {hit && walled ? (
        <View style={[styles.point, { left: middle, top: foot }]}>
          <Part clock={clock} keys={keys.comes} style={styles.point}>
            <Part clock={clock} keys={beatenFrom} style={styles.point}>
              <View style={[styles.point, { left: size.door.x + size.door.width / 2 - safe.width / 2, top: size.door.y + size.door.height / 2 - safe.height }]}>
                <Part clock={clock} keys={keys.flies} style={styles.point}>
                  <View style={[styles.at, { left: -size.door.width / 2, top: -size.door.height / 2, width: size.door.width, height: size.door.height }]}>
                    <Front id={intruder.id} size={size} turn={turn} />
                  </View>
                </Part>
              </View>
            </Part>
          </Part>
        </View>
      ) : null}
      {ask ? (
        <Animated.View entering={calm ? undefined : FadeIn.duration(150).delay(scaled(blow.slip))} style={[styles.at, { left: ask.x, top: ask.y }]}>
          <Lines words={ask.words} width={ask.width} />
        </Animated.View>
      ) : null}
      <View style={[styles.point, { left: layout.title.x + layout.title.width / 2, top: layout.title.y + layout.title.height / 2 }]}>
        <Part key={title} clock={title === first.title ? clock : after} keys={title === first.title ? keys.title : keys.again} style={styles.point}>
          <View style={[styles.at, { left: -layout.title.width / 2, top: -tall / 2 }]}>
            <Words words={heading} width={layout.title.width} />
          </View>
          {under ? (
            <View style={[styles.at, { left: -(layout.title.width - 20) / 2, top: tall / 2 - under.height }]}>
              <Lines words={under} width={layout.title.width - 20} />
            </View>
          ) : null}
        </Part>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  point: { position: "absolute", width: 0, height: 0 },
  at: { position: "absolute" },
  shadow: { position: "absolute", borderRadius: 999, backgroundColor: paint.ink, opacity: 0.28 },
});
