import { memo, useEffect, useMemo, useRef, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn, useSharedValue, type SharedValue } from "react-native-reanimated";
import { bigWords } from "../bigWords";
import { Block } from "../Block";
import { run, useIdle } from "../clock";
import type { Key } from "../keys";
import { LEAVE } from "../leave";
import { fitSize } from "../metrics";
import { Part } from "../Part";
import type { SceneFrame } from "../frame";
import { useClock } from "../useClock";
import type { Scene } from "../useScene";
import { Minus } from "../verdict/VerdictArt";
import { Words as Letters } from "../Words";
import { Count, Figure, Front, Hand, Placard, Pointer, Words } from "./HandArt";
import { handWords, pokedBox, rowInside, TOUCH, type HandBox, type JabsLayout, type RowsLayout } from "./layout";
import { beaten, COMES, FINGER, HAMMER, HAMMERS, jabs, JUMPS, lands, NO, NOW, nudged, POKE, POKED, RISE, rises, ROWS, SAID, SHAKES, slidesIn, SQUEEZE, SQUEEZES, SWAY, SWAYS, TIPS, type JabTimes } from "./steps";

const REST: readonly Key[] = [{ at: 0 }];

export interface Person {
  id: string;
  name: string;
}

interface GiantProps {
  scene: Scene;
  box: HandBox;
  /** Who reads: their name is on the cuff. */
  reader: Person;
  text: string;
  sub?: string;
  /** A number in place of the words, hammered in at each new one. */
  figure?: string | null;
  /** Comes up from under the dock, squeezes where it is, or is simply there. */
  arrives: "rises" | "squeezes" | "none";
  /** Somebody on the tip of the index. */
  poked?: { person: Person; over: number } | null;
  idle?: boolean;
}

/** The giant foam hand that asks everything in this game. */
export function Giant({ scene, box, reader, text, sub, figure = null, arrives, poked = null, idle = false }: GiantProps) {
  const { frame, calm } = scene;
  const { width, height } = frame;
  const enter = useClock(arrives === "rises" ? RISE : SQUEEZE, calm || arrives === "none");
  const poke = useClock(POKE, calm);
  const hammer = useSharedValue(HAMMER);
  useEffect(() => {
    if (figure !== null && !calm) run(hammer, HAMMER);
  }, [figure]);
  const sway = useSharedValue(SWAY);
  useIdle(sway, idle && !scene.still, { length: SWAY, first: 2_400, every: 4_600, times: 3 });
  const { cuff, words } = box;
  const low = cuff.y + cuff.height / 2;
  const comes = useMemo(() => (arrives === "rises" ? rises(low - frame.head + 40) : arrives === "squeezes" ? SQUEEZES : REST), [arrives, low, frame]);
  const written = useMemo(() => handWords(box, text, sub), [box, text, sub]);
  const board = poked ? pokedBox(frame, box, poked.over) : null;
  const print = (
    <View style={[styles.at, { left: words.x, top: words.y }]}>
      <Words box={words} words={written} />
    </View>
  );
  return (
    <Animated.View entering={calm ? FadeIn.duration(150) : undefined} style={[styles.origin, { width, height }]} pointerEvents="none">
      <View style={[styles.point, { left: cuff.x, top: low }]}>
        <Part clock={enter} keys={comes} style={styles.point}>
          <Part clock={hammer} keys={HAMMERS} style={styles.point}>
            <Part clock={sway} keys={SWAYS} style={styles.point}>
              <View style={[styles.point, { left: -cuff.x, top: -low }]}>
                <View style={[styles.point, { left: box.x, top: box.top }]}>
                  <Hand k={box.k} palm={box.palm} index={box.index} />
                  {figure === null ? null : <Figure box={box} text={figure} />}
                </View>
                {figure === null && !words.beside ? print : null}
                <View style={[styles.at, { left: cuff.x - cuff.width / 2, top: cuff.y - cuff.height / 2 }]}>
                  <Block id={reader.id} name={reader.name} width={cuff.width} height={cuff.height} size={fitSize(reader.name, "numeral", cuff.height * 0.8, cuff.width - 40)} />
                </View>
              </View>
            </Part>
          </Part>
        </Part>
      </View>
      {words.beside ? print : null}
      {poked && board ? (
        <View style={[styles.point, { left: board.x, top: board.y }]}>
          <Part clock={poke} keys={POKED} style={styles.point}>
            <Placard id={poked.person.id} name={poked.person.name} width={board.width} height={board.height} />
          </Part>
        </View>
      ) : null}
    </Animated.View>
  );
}

/** Zero: the hand falls forward, and points at whoever looks. */
export function Now({ scene, box, text }: { scene: Scene; box: HandBox; text: string }) {
  const { frame, calm } = scene;
  const { width, head, base, room, wide, scale } = frame;
  const clock = useClock(NOW, calm);
  const across = wide ? width * 0.5 : width - 24;
  const words = useMemo(() => bigWords(text, across, wide ? room * 0.7 : room * 0.26, 124 * Math.max(1, scale), 2), [text, across, room, wide, scale]);
  const tall = words.lines.length * words.pitch;
  const free = wide ? room : room - tall - 20;
  const k = Math.min(1.16 * Math.max(1, scale), free / 384, (width - 30) / 370);
  return (
    <Animated.View entering={calm ? FadeIn.duration(150) : undefined} style={[styles.origin, { width, height: base }]} pointerEvents="none">
      <View style={[styles.point, { left: box.x, top: box.cuff.y + box.cuff.height / 2 }]}>
        <Part clock={clock} keys={TIPS} style={styles.point}>
          <View style={[styles.point, { top: box.top - box.cuff.y - box.cuff.height / 2 }]}>
            <Hand k={box.k} palm={box.palm} index={box.index} />
          </View>
        </Part>
      </View>
      <View style={[styles.point, { left: wide ? width * 0.76 : width / 2, top: wide ? head + room / 2 : base - 8 - free / 2 }]}>
        <Part clock={clock} keys={COMES} style={styles.point}>
          <Front k={k} />
        </Part>
      </View>
      <View style={[styles.point, { left: wide ? 24 + across / 2 : width / 2, top: wide ? head + room / 2 : head + 8 + tall / 2 }]}>
        <Part clock={clock} keys={SAID} style={styles.point}>
          <View style={[styles.at, { left: -across / 2, top: -tall / 2 }]}>
            <Letters words={words} width={across} />
          </View>
        </Part>
      </View>
    </Animated.View>
  );
}

interface RowProps {
  layout: RowsLayout;
  index: number;
  total: number;
  person: Person;
  count: number;
  /** Each finger is counted, or one hand says that this is the name. */
  counted: boolean;
  enter: SharedValue<number>;
  no: SharedValue<number>;
  /** The last tap on this board was one too many. */
  refused: boolean;
  /** One too many somewhere: the minus buttons show themselves. */
  jumps: boolean;
  calm: boolean;
  label: string;
  minusLabel: string;
  onAdd: (id: string) => void;
  onTakeBack: (id: string) => void;
}

/** A name, and the hands that point at it from the edge of the screen. */
export const Row = memo(function Row({ layout, index, total, person, count, counted, enter, no, refused, jumps, calm, label, minusLabel, onAdd, onTakeBack }: RowProps) {
  const { width, height, k, cols, names } = layout;
  const { x, y, left } = layout.cells[index]!;
  const way = left ? 1 : -1;
  const inside = useMemo(() => rowInside(layout, person.name, count, counted), [layout, person.name, count, counted]);
  const hit = useSharedValue(FINGER);
  const had = useRef(count);
  useEffect(() => {
    if (count > had.current && !calm) run(hit, FINGER);
    had.current = count;
  }, [count]);
  const slides = useMemo(() => slidesIn(index, total, left), [index, total, left]);
  const pushed = useMemo(() => nudged(way), [way]);
  /** From the side the hands come from. */
  const from = (reach: number) => (left ? reach : width - reach);
  const middle = height / 2;
  return (
    <View style={[styles.at, { left: x, top: y, width, height, overflow: cols > 2 ? "hidden" : "visible" }]}>
      <Part clock={enter} keys={slides} style={{ width, height }}>
        <Part clock={no} keys={refused ? SHAKES : REST} style={{ width, height }}>
          <Part clock={hit} keys={pushed} style={{ width, height }}>
            <Block id={person.id} name={person.name} width={width} height={height} size={inside.size} side={left ? "end" : "start"} />
            {counted && count > 0 ? (
              <View style={[styles.point, { left: from(width - 14 - names - 10 - inside.radius), top: middle - 2 }]}>
                <Count count={count} r={inside.radius} />
              </View>
            ) : null}
          </Part>
          {inside.reach.map((reach, i) => (
            <Animated.View key={i} exiting={calm ? undefined : left ? LEAVE.toLeft : LEAVE.toRight} style={[styles.point, { left: from(reach), top: middle - 20 * k + (count > 1 ? (((i * 5) % 3) - 1) * height * 0.05 : 0) }]}>
              <Reaching k={k} way={way} calm={calm} />
            </Animated.View>
          ))}
          {counted && count > 0 ? (
            <View style={[styles.point, { left: from(TOUCH / 2), top: middle }]}>
              <Part clock={no} keys={jumps ? JUMPS : REST} style={styles.point}>
                <Minus />
              </Part>
            </View>
          ) : null}
        </Part>
      </Part>
      <Pressable accessibilityRole={counted ? "button" : "checkbox"} accessibilityLabel={label} accessibilityState={counted ? undefined : { checked: count > 0 }} onPress={() => onAdd(person.id)} style={[styles.at, { left: 0, top: 0, width, height }]} />
      {counted && count > 0 ? <Pressable accessibilityRole="button" accessibilityLabel={minusLabel} onPress={() => onTakeBack(person.id)} style={[styles.at, { left: left ? -10 : width - TOUCH - 6, top: 0, width: TOUCH + 16, height }]} /> : null}
    </View>
  );
});

function Reaching({ k, way, calm }: { k: number; way: 1 | -1; calm: boolean }) {
  const clock = useClock(FINGER, calm);
  const keys = useMemo(() => lands(way), [way]);
  return (
    <Part clock={clock} keys={keys} style={styles.point}>
      <Pointer k={k} mirrored={way < 0} />
    </Part>
  );
}

interface BoardsProps {
  scene: Scene;
  layout: RowsLayout;
  people: readonly Person[];
  fingers: Readonly<Record<string, number>>;
  counted: boolean;
  refused: { id: string; n: number };
  labelOf: (person: Person, count: number) => string;
  minusLabelOf: (person: Person) => string;
  onAdd: (id: string) => void;
  onTakeBack: (id: string) => void;
  question: ReactNode;
}

/** Everybody on a board: a touch for each finger. */
export function Boards({ scene, layout, people, fingers, counted, refused, labelOf, minusLabelOf, onAdd, onTakeBack, question }: BoardsProps) {
  const { calm, reduce, frame } = scene;
  const enter = useClock(ROWS, calm);
  const no = useSharedValue(NO);
  useEffect(() => {
    if (refused.n > 0 && !reduce) run(no, NO);
  }, [refused.n]);
  return (
    <Animated.View entering={calm ? FadeIn.duration(150) : undefined} style={[styles.origin, { width: frame.width, height: frame.base }]}>
      <View style={[styles.at, { left: layout.question.x, top: layout.question.y }]} pointerEvents="none">
        {question}
      </View>
      {people.map((person, i) => (
        <Row
          key={person.id}
          layout={layout}
          index={i}
          total={people.length}
          person={person}
          count={fingers[person.id] ?? 0}
          counted={counted}
          enter={enter}
          no={no}
          refused={refused.n > 0 && refused.id === person.id}
          jumps={refused.n > 0}
          calm={calm}
          label={labelOf(person, fingers[person.id] ?? 0)}
          minusLabel={minusLabelOf(person)}
          onAdd={onAdd}
          onTakeBack={onTakeBack}
        />
      ))}
    </Animated.View>
  );
}

/** Whoever was pointed at the most, and all these hands back on their name. */
export function Jabs({ scene, layout, times, winners, sub, from }: { scene: Scene; layout: JabsLayout; times: JabTimes; winners: readonly Person[]; sub?: string; from: ReadonlyArray<{ x: number; y: number; width: number; height: number } | null> }) {
  const { frame, calm } = scene;
  const clock = useClock(times.length, calm);
  return (
    <Animated.View entering={calm ? FadeIn.duration(150) : undefined} style={[styles.origin, { width: frame.width, height: frame.height }]} pointerEvents="none">
      {winners.map((person, i) => {
        const target = layout.targets[i];
        return target ? <Jabbed key={person.id} frame={frame} clock={clock} times={times} target={target} k={layout.k} person={person} sub={target.height > 64 ? sub : undefined} from={from[i] ?? null} /> : null;
      })}
    </Animated.View>
  );
}

function Jabbed({ frame, clock, times, target, k, person, sub, from }: { frame: SceneFrame; clock: SharedValue<number>; times: JabTimes; target: JabsLayout["targets"][number]; k: number; person: Person; sub?: string; from: { x: number; y: number; width: number; height: number } | null }) {
  const { x, y, width, height, slots } = target;
  const keys = useMemo(() => {
    const far = Math.max(frame.width, frame.base - frame.head) * 0.9;
    const start: Key | null = from ? { at: 0, x: from.x + from.width / 2 - x, y: from.y + from.height / 2 - y, sx: from.width / width, sy: from.height / height } : null;
    const own = { ...times, starts: times.starts.slice(0, slots.length) };
    return { board: beaten(own, slots.map((slot) => slot.turn), start), hands: slots.map((_, i) => jabs(times.starts[i] ?? 0, far)) };
  }, [frame, times, target]);
  return (
    <View style={[styles.point, { left: x, top: y }]}>
      <Part clock={clock} keys={keys.board} style={styles.point}>
        <Placard id={person.id} name={person.name} sub={sub} width={width} height={height} />
      </Part>
      {slots.map((slot, i) => (
        <View key={i} style={[styles.point, { left: slot.x * (width / 2 - 10), top: slot.y * (height / 2 - 10), transform: [{ rotate: `${slot.turn}deg` }] }]}>
          <Part clock={clock} keys={keys.hands[i]!} style={styles.point}>
            <Pointer k={k * slot.k} flipped={Math.abs(slot.turn) > 90} />
          </Part>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  origin: { position: "absolute", left: 0, top: 0 },
  point: { position: "absolute", width: 0, height: 0 },
  at: { position: "absolute" },
});
