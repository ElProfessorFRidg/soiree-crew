import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { scaled } from "@crew/design-tokens";
import type { DrawingTransport, Picture, Stroke } from "@crew/games";
import { haptic } from "@/motion/haptics";
import { bezier, CURVES } from "../curves";
import { run } from "../clock";
import { paint } from "../colours";
import { SinkButton } from "../Dock";
import type { Key } from "../keys";
import { LEAVE, pushedOff } from "../leave";
import { FONT } from "../metrics";
import { Part } from "../Part";
import type { Person } from "../safe/Safes";
import { Lines } from "../secret/Lines";
import { sentence } from "../sentence";
import { useClock } from "../useClock";
import { useMoves } from "../useMoves";
import type { Scene } from "../useScene";
import { Words } from "../Words";
import { InkSheet } from "./InkSheet";
import { Cover, CrackLines, Drawn, Half, halfRoom, PadBody, Page, Pencil, PencilPoint, Pin, Plank, Rings, Shaft, SheetWord, Snap, Splinter, TornSheet } from "./PencilArt";
import { HOLES, nameEnd, PAD, tip, type BrokenLayout, type DrawLayout, type FoundLayout, type ReadyLayout, type SheetSpot } from "./layout";
import { ARRIVE, boardLands, BREAK, BROKEN, bursts, COVER, CRACKS, FOUND, GO, halfStays, inkGoes, NOTCH, padComes, padFalls, padGrows, pencilComes, pencilRises, PINNED, pinGoesIn, pointFlies, SHAKE, SHAKES, sheetSlides, SPLINTERS, splinterFlies, swells, tears, titleSlams, wordComes } from "./steps";

const middle = (box: { x: number; width: number }) => box.x + box.width / 2;

interface ReadyProps {
  scene: Scene;
  layout: ReadyLayout;
  person: Person;
  /** The word, only while the person who draws looks at it. */
  page: { top: string; word: string } | null;
  swap: { label: string; onPress: () => void } | null;
  label: string;
  /** The first pad of the game is already on the table. */
  first: boolean;
  press: { onPressIn: () => void; onPressOut: () => void; onPress: () => void };
}

/** A shut pad with somebody's name on its cover, and their pencil across it. A finger turns the cover over. */
export function Ready({ scene, layout, person, page, swap, label, first, press }: ReadyProps) {
  const { frame, calm, reduce, drunk, lock } = scene;
  const { pad, pencil } = layout;
  const open = page !== null;
  const enter = useClock(ARRIVE, calm || first);
  const comes = useMemo(() => padComes(frame.height - pad.y + 40), [frame.height, pad.y]);
  const rolls = useMemo(() => pencilComes(frame.width * 1.2, pencil.turn), [frame.width, pencil.turn]);
  const angle = useSharedValue(open ? COVER.up : 0);
  const was = useRef(open);
  useEffect(() => {
    if (was.current === open) return;
    was.current = open;
    haptic.select();
    const to = open ? COVER.up : 0;
    const [a, b, c, d] = open ? CURVES.inOut : CURVES.in;
    const ease = (t: number) => {
      "worklet";
      return bezier(t, a, b, c, d);
    };
    angle.value = calm ? to : withTiming(to, { duration: scaled(open ? COVER.opens : COVER.shuts), easing: ease });
  }, [open]);
  const tall = pad.height - PAD.pile - 11;
  const half = tall / 2;
  const turned = useAnimatedStyle(() => ({
    opacity: angle.value > 92 ? 0 : 1,
    transform: [{ perspective: 1_200 }, { translateY: -half }, { rotateX: `${angle.value}deg` }, { translateY: half }],
  }), [half]);
  return (
    <Animated.View entering={calm && !first ? FadeIn.duration(150) : undefined} style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }} {...press} style={[styles.at, { left: pad.x, top: pad.y, width: pad.width, height: pad.height }]}>
        <Part clock={enter} keys={comes} style={{ width: pad.width, height: pad.height }}>
          <PadBody width={pad.width} height={pad.height} />
          {page ? (
            <Animated.View entering={reduce ? FadeIn.duration(150) : undefined} style={[styles.at, { left: 0, top: 10 }]}>
              <Page top={page.top} word={page.word} width={pad.width} height={tall} foot={layout.foot} />
            </Animated.View>
          ) : null}
          <Animated.View style={[styles.at, { left: 0, top: 10, width: pad.width, height: tall }, turned]}>
            <Cover id={person.id} name={person.name} width={pad.width} height={tall} />
          </Animated.View>
          <Rings width={pad.width} />
        </Part>
      </Pressable>
      <View style={[styles.at, { left: pencil.x, top: pencil.y }]} pointerEvents="none">
        <Part clock={enter} keys={rolls} style={{ width: pencil.length, height: pencil.thick }}>
          <Pencil id={person.id} length={pencil.length} thick={pencil.thick} />
        </Part>
      </View>
      {page && swap ? (
        <Animated.View entering={calm ? undefined : FadeIn.duration(120).delay(90)} style={[styles.at, styles.middle, { left: layout.swap.x, width: layout.swap.width, top: layout.swap.y }]}>
          <SinkButton kind="secondary" label={swap.label} height={layout.swap.height} big={drunk} held={lock.locked} room={layout.swap.width} onPress={swap.onPress} />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

/** Its length is the time that is left. It never gets shorter than the name on it. */
export const LivePencil = memo(function LivePencil({ person, lying, share, calm }: { person: Person; lying: DrawLayout["pencil"]; share: number; calm: boolean }) {
  const { length, thick } = lying;
  const body = length - tip(thick);
  const most = Math.max(0, body - nameEnd(person.name, thick));
  const gone = (1 - share) * most;
  const off = useSharedValue(gone);
  useEffect(() => {
    off.value = calm ? gone : withTiming(gone, { duration: scaled(NOTCH) });
  }, [gone, calm]);
  const back = useAnimatedStyle(() => ({ transform: [{ translateX: -off.value }] }));
  const still = useAnimatedStyle(() => ({ transform: [{ translateX: off.value }] }));
  return (
    <>
      <Animated.View style={[styles.at, styles.window, { left: 0, top: 0, width: body, height: thick }, back]}>
        <Animated.View style={still}>
          <Shaft id={person.id} length={body + 4} thick={thick} name={person.name} />
        </Animated.View>
      </Animated.View>
      <Animated.View style={[styles.point, { left: body, top: 0 }, back]}>
        <PencilPoint thick={thick} />
      </Animated.View>
    </>
  );
});

interface BoardProps {
  scene: Scene;
  layout: Pick<DrawLayout, "pad" | "canvas" | "pencil" | "count">;
  person: Person;
  transport: DrawingTransport;
  picture: Picture;
  colour: string;
  /** A finger may draw. */
  enabled: boolean;
  /** The clock runs: the last seconds shake the pencil. */
  running?: boolean;
  label: string;
  /** Seconds left, out of so many. */
  count: number;
  seconds: number;
  /** For a screen reader. */
  countLabel: string;
  /** Where the pad and the pencil were while it was shut. */
  from: ReadyLayout | null;
  /** Nothing was on the table: a new pad comes up, then its pencil. */
  comes?: boolean;
}

/** The sheet, open, under a pencil that wears out. */
export function Board({ scene, layout, person, transport, picture, colour, enabled, running = enabled, label, count, seconds, countLabel, from, comes = false }: BoardProps) {
  const { frame, calm, drunk } = scene;
  const { pad, pencil, canvas } = layout;
  const enter = useClock(comes ? ARRIVE : GO, calm || (from === null && !comes));
  const [start] = useState(from);
  const [first] = useState({ pad, pencil });
  const keys = useMemo(() => {
    if (comes) return { pad: padComes(frame.height - first.pad.y + 40), pencil: pencilComes(frame.width * 1.1, 0) };
    if (!start) return { pad: REST, pencil: REST };
    const [was, held] = [start.pad, start.pencil];
    const s = held.thick / pencil.thick;
    return {
      pad: padGrows({ x: middle(was) - middle(pad), y: was.y + was.height / 2 - pad.y - pad.height / 2, sx: was.width / pad.width, sy: was.height / pad.height }),
      pencil: pencilRises({ x: held.x + held.length / 2 - pencil.x - pencil.length / 2, y: held.y + held.thick / 2 - pencil.y - pencil.thick / 2, r: held.turn, sx: s, sy: s }),
    };
  }, [start, first]);
  const shake = useSharedValue(SHAKE);
  const late = running && count <= CRACKS[0] && count > 0;
  useEffect(() => {
    if (!late) return;
    haptic.holdTick();
    if (!calm) run(shake, SHAKE);
  }, [late ? count : 0]);
  const cracks = running ? CRACKS.filter((at) => count <= Math.ceil(at)).length : 0;
  const sheet = useMoves(pad, calm);
  const lying = useMoves({ x: pencil.x, y: pencil.y, width: pencil.length, height: pencil.thick }, calm);
  const inside = useMemo(() => ({ x: canvas.x - pad.x, y: canvas.y - pad.y, width: canvas.width, height: canvas.height }), [canvas, pad]);
  return (
    <Animated.View entering={from === null && !comes ? FadeIn.duration(150) : undefined} style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View style={[styles.at, { left: pad.x, top: pad.y, width: pad.width, height: pad.height }, sheet]} pointerEvents="box-none">
        {/* What is on the sheet moves with it: somebody may have drawn before this phone came. */}
        <Part clock={enter} keys={keys.pad} style={{ width: pad.width, height: pad.height }} live>
          <View style={styles.at} pointerEvents="none">
            <PadBody width={pad.width} height={pad.height} />
          </View>
          <InkSheet transport={transport} picture={picture} colour={colour} line={drunk ? 0.022 : 0.016} box={inside} enabled={enabled} label={label} />
          <View style={styles.at} pointerEvents="none">
            <Rings width={pad.width} />
          </View>
        </Part>
      </Animated.View>
      <Animated.View style={[styles.at, { left: pencil.x, top: pencil.y, width: pencil.length, height: pencil.thick }, lying]} pointerEvents="none">
        <Part clock={enter} keys={keys.pencil} style={{ width: pencil.length, height: pencil.thick }}>
          <Part clock={shake} keys={SHAKES} style={{ width: pencil.length, height: pencil.thick }}>
            <LivePencil person={person} lying={pencil} share={seconds > 0 ? count / seconds : 0} calm={calm} />
            {cracks > 0 ? <CrackLines x={nameEnd(person.name, pencil.thick) + pencil.thick * 0.02} thick={pencil.thick} count={cracks} /> : null}
          </Part>
        </Part>
      </Animated.View>
      <Count layout={layout} count={count} label={countLabel} seconds={seconds} />
    </Animated.View>
  );
}

const REST: readonly Key[] = [{ at: 0 }];

/** Seconds, big, where the pencil no longer is. */
export const Count = memo(function Count({ layout, count, seconds, label }: { layout: Pick<DrawLayout, "count" | "pencil">; count: number; seconds: number; label: string }) {
  const { right, y, size } = layout.count;
  return (
    <View style={[styles.at, { right, top: y, height: layout.pencil.thick, justifyContent: "center" }]} pointerEvents="none" accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: seconds, now: count }}>
      <Text style={{ fontFamily: FONT.numeral, fontSize: size, lineHeight: size * 1.1, color: count <= CRACKS[0] ? "#FFB3A5" : paint.cream, fontVariant: ["tabular-nums"] }} allowFontScaling={false}>
        {count}
      </Text>
    </View>
  );
});

/** The pad as it was a moment ago, without its sheet: it drops under the table. */
function PadGoes({ clock, layout, at, down, person }: { clock: SharedValue<number>; layout: Pick<DrawLayout, "pad" | "pencil">; at: number; down: number; /** Whose stub goes with it. */ person?: Person }) {
  const { pad, pencil } = layout;
  const keys = useMemo(() => padFalls(at, down), [at, down]);
  return (
    <>
      <View style={[styles.at, { left: pad.x, top: pad.y }]}>
        <Part clock={clock} keys={keys} style={{ width: pad.width, height: pad.height }}>
          <PadBody width={pad.width} height={pad.height} />
          <Rings width={pad.width} />
        </Part>
      </View>
      {person ? (
        <View style={[styles.at, { left: pencil.x, top: pencil.y }]}>
          <Part clock={clock} keys={keys} style={{ width: pencil.length, height: pencil.thick }}>
            <LivePencil person={person} lying={pencil} share={0} calm />
          </Part>
        </View>
      ) : null}
    </>
  );
}

/** Where the torn sheet is while it is still on the pad, seen from where it ends. */
const onPad = ({ pad }: Pick<DrawLayout, "pad">, spot: SheetSpot) => ({ x: middle(pad) - spot.x, y: pad.y + PAD.top - (HOLES * spot.k + 4) / spot.k - spot.y });

interface PinnedProps {
  scene: Scene;
  clock: SharedValue<number>;
  board: Pick<DrawLayout, "pad" | "pencil" | "canvas">;
  sheet: SheetSpot;
  strokes: readonly Stroke[];
  drawer: Person;
  /** Whose pin. */
  by: Person;
  /** "C'était « un phare »." */
  was: string;
}

/** The sheet is torn off its pad and pinned on the wall. The pad and what is left of the pencil drop. */
export function Pinned({ scene, clock, board, sheet, strokes, drawer, by, was }: PinnedProps) {
  const { frame, calm } = scene;
  const keys = useMemo(() => ({ sheet: tears(onPad(board, sheet), 1 / sheet.k), word: wordComes(380) }), [board, sheet]);
  return (
    <>
      {calm ? null : <PadGoes clock={clock} layout={board} at={FOUND.falls} down={frame.height} person={drawer} />}
      <View style={[styles.point, { left: sheet.x, top: sheet.y }]}>
        <Part clock={clock} keys={calm ? HUNG : keys.sheet} style={styles.point}>
          <TornSheet spot={sheet} canvas={board.canvas} strokes={strokes} />
          <Part clock={clock} keys={keys.word} style={styles.point}>
            <SheetWord spot={sheet} text={was} />
          </Part>
        </Part>
      </View>
      <View style={[styles.point, { left: sheet.x, top: sheet.y + 12 }]}>
        <Part clock={clock} keys={pinGoesIn} style={styles.point}>
          <Pin id={by.id} k={(frame.low || frame.wide ? 0.9 : 1.2) * Math.max(1, frame.scale * 0.8)} />
        </Part>
      </View>
    </>
  );
}

interface FoundProps {
  scene: Scene;
  board: DrawLayout;
  layout: FoundLayout;
  picture: Picture;
  drawer: Person;
  winner: Person;
  was: string;
  title: string;
  points: string;
}

/** The sheet goes on the wall, and whoever found it is named under it. */
export function Found({ scene, board, layout, picture, drawer, winner, was, title, points }: FoundProps) {
  const { frame, calm } = scene;
  const { sheet, board: plank } = layout;
  const [strokes] = useState(picture.strokes);
  const clock = useClock(FOUND.length, calm);
  const score = useMemo(() => sentence(points, "title", layout.points.width, layout.points.height, 23 * Math.max(1, frame.scale), 15), [points, layout.points, frame.scale]);
  return (
    <Animated.View entering={calm ? FadeIn.duration(150) : undefined} exiting={calm ? undefined : pushedOff(frame.width)} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Pinned scene={scene} clock={clock} board={board} sheet={sheet} strokes={strokes} drawer={drawer} by={winner} was={was} />
      <View style={[styles.at, { left: plank.x, top: plank.y }]}>
        <Part clock={clock} keys={boardLands} style={{ width: plank.width, height: plank.height }}>
          <Plank id={winner.id} text={title} width={plank.width} height={plank.height} />
        </Part>
      </View>
      <View style={[styles.at, { left: layout.points.x, top: layout.points.y }]}>
        <Part clock={clock} keys={pointsCome}>
          <Lines words={score} width={layout.points.width} />
        </Part>
      </View>
    </Animated.View>
  );
}
const pointsCome = wordComes(FOUND.points);
const HUNG: readonly Key[] = [{ at: 0, r: PINNED }];
const LEANS: readonly Key[] = [{ at: 0, r: 1.5 }];

interface BrokenProps {
  scene: Scene;
  board: DrawLayout;
  layout: BrokenLayout;
  picture: Picture;
  drawer: Person;
  was: string;
}

/** Time is up: what is left of the pencil swells, bends, and breaks over the drawing. */
export function Broken({ scene, board, layout, picture, drawer, was }: BrokenProps) {
  const { frame, calm } = scene;
  const { title, sheet, x, y, thick, left, right } = layout;
  const [strokes] = useState(picture.strokes);
  const clock = useClock(BROKEN.length, calm);
  const keys = useMemo(() => {
    const s = board.pencil.thick / thick;
    const from = { x: board.pencil.x + left * s - x, y: board.pencil.y + board.pencil.thick / 2 - y, s };
    return {
      whole: swells({ ...from, x: from.x + ((left + right) * s) / 2 - (left + right) / 2 + left * (1 - s) }),
      right: pointFlies({ x: -thick * 0.05, y: -thick * 0.4, s: 1 }),
      sheet: sheetSlides({ x: onPad(board, sheet).x, y: board.pad.y + PAD.top - (HOLES * sheet.k + 4 + sheet.line - 10) / sheet.k - sheet.y }, 1 / sheet.k),
      word: wordComes(BREAK + 200),
      bits: SPLINTERS.map((_, i) => splinterFlies(i, frame.height * 0.6)),
    };
  }, [board, layout, frame.height]);
  return (
    <Animated.View entering={calm ? FadeIn.duration(150) : undefined} exiting={calm ? undefined : LEAVE.fall} style={StyleSheet.absoluteFill} pointerEvents="none">
      {calm ? null : (
        <>
          <PadGoes clock={clock} layout={board} at={BREAK} down={frame.height} />
          <View style={[styles.at, { left: board.canvas.x, top: board.canvas.y }]}>
            <Part clock={clock} keys={inkGoes}>
              <Drawn strokes={strokes} width={board.canvas.width} height={board.canvas.height} />
            </Part>
          </View>
        </>
      )}
      <View style={[styles.at, { left: title.x, top: title.y }]}>
        <Part clock={clock} keys={titleSlams} style={{ width: title.width, height: title.height }}>
          <Words words={title.words} width={title.width} />
        </Part>
      </View>
      <View style={[styles.point, { left: sheet.x, top: sheet.y }]}>
        <Part clock={clock} keys={calm ? LEANS : keys.sheet} style={styles.point}>
          <TornSheet spot={sheet} canvas={board.canvas} strokes={strokes} above />
          <Part clock={clock} keys={keys.word} style={styles.point}>
            <SheetWord spot={sheet} text={was} above />
          </Part>
        </Part>
      </View>
      <View style={[styles.point, { left: x, top: y }]}>
        <Part clock={clock} keys={bursts} style={styles.point}>
          <Snap k={thick / 88} />
        </Part>
        {calm ? null : (
          <Part clock={clock} keys={keys.whole} style={{ left: -left, top: -thick / 2, width: left + right, height: thick }}>
            <Pencil id={drawer.id} length={left + right} thick={thick} name={drawer.name} room={halfRoom(left, thick)} />
            <CrackLines x={left - thick * 0.04} thick={thick} count={CRACKS.length} />
          </Part>
        )}
        <Part clock={clock} keys={halfStays} style={styles.point}>
          <Half id={drawer.id} length={left} thick={thick} name={drawer.name} />
        </Part>
        <Part clock={clock} keys={keys.right} style={styles.point}>
          <Half id={drawer.id} length={right} thick={thick} />
        </Part>
        {calm ? null : keys.bits.map((bit, i) => (
          <Part key={i} clock={clock} keys={bit} style={styles.point}>
            <Splinter id={drawer.id} index={i} />
          </Part>
        ))}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  at: { position: "absolute" },
  point: { position: "absolute", width: 0, height: 0 },
  middle: { alignItems: "center" },
  window: { overflow: "hidden" },
});
