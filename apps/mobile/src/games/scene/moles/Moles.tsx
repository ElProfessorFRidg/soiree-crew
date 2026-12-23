import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn, useSharedValue } from "react-native-reanimated";
import { haptic } from "@/motion/haptics";
import { bigWords } from "../bigWords";
import { run, useIdle } from "../clock";
import { paint } from "../colours";
import { picture, T } from "../draw";
import type { Key } from "../keys";
import { dives, LEAVE } from "../leave";
import { fitSize } from "../metrics";
import { Part } from "../Part";
import type { Person, SecretCard } from "../safe/Safes";
import { Lines } from "../secret/Lines";
import { sentence, type Sentence } from "../sentence";
import { useClock } from "../useClock";
import { useRoundTimer } from "../useRoundTimer";
import type { Scene } from "../useScene";
import { useTimers } from "../useTimers";
import { Bed, Boot, Carrot, Clod, Field, Helmet, Hill, Lamp, Lawn, Light, Mound, Note, Paw, Pit, Shovel, Sign } from "./MoleArt";
import { HELMET, lensOf, signName, type Box, type DigLayout, type GardenLayout, type LookLayout, type Spot, type TalkLayout } from "./layout";
import { bootLands, CLODS, DIG, digs, FIDGET, FIDGETS, GARDEN, gardenFalls, grips, JERK, jerks, LIGHT, lights, moundRises, noteLands, planted, popsOut, signPressed, signStands, slams, soilRises, SPROUT, sprouts, SURFACE, surfaces, thrown, WAVE, waves } from "./steps";

const REST: readonly Key[] = [{ at: 0 }];
const SUNK: readonly Key[] = [{ at: 0, y: 6 }];

/** Big dark letters in the light of a lamp, with a small line over or under them. */
function InLight({ box, words, top, sub, scale }: { box: Box; words: string; top?: string; sub?: string; scale: number }) {
  const { width, height } = box;
  const drawn = useMemo(() => {
    const small = Math.max(15, Math.min(20 * scale, height * 0.16));
    const head = top ? small * 1.5 : 0;
    const under = sub ? sentence(sub, "title", width, small * 2.6, small * 1.08, 13) : null;
    const foot = under ? under.height + small * 0.5 : 0;
    const big = bigWords(words, width, height - head - foot, 78 * scale, 2);
    const tall = head + big.pitch * big.lines.length + foot;
    const from = (height - tall) / 2;
    return picture(
      width,
      height,
      null,
      top ? T(width / 2, from + small * 0.9, top, "bold", fitSize(top, "bold", small, width * 0.7), "#5A4A22", "middle") : null,
      ...big.lines.map((line, i) => T(width / 2, from + head + big.size * 0.8 + i * big.pitch, line, "numeral", big.size, paint.ink, "middle")),
      ...(under ? under.lines.map((line, i) => T(width / 2, from + tall - under.height + under.size * 0.86 + i * under.pitch, line, "title", under.size, paint.ink, "middle")) : []),
    );
  }, [width, height, words, top, sub, scale]);
  return drawn;
}

interface LookProps {
  scene: Scene;
  layout: LookLayout;
  person: Person;
  words: Sentence;
  /** The word, only while its owner looks. */
  card: SecretCard | null;
  seen: boolean;
  first: boolean;
  label: string;
  press: { onPressIn: () => void; onPressOut: () => void; onPress: () => void };
}

/** Somebody's helmet on its molehill: a finger on it and the lamp writes on the wall. */
export function LookHelmet({ press, label, ...turn }: LookProps) {
  const { scene, layout, person, card } = turn;
  const { frame } = scene;
  const { helmet, mound } = layout;
  const top = lensOf(helmet).y - 60 * helmet.k;
  const hill = frame.wide ? 520 * helmet.k : frame.width;
  return (
    <View style={StyleSheet.absoluteFill}>
      <HelmetTurn key={person.id} {...turn} />
      <View style={[styles.point, { left: helmet.x - hill / 2, top: mound }]} pointerEvents="none">
        <Mound width={hill} y={mound} base={frame.base} />
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: card !== null }} pressRetentionOffset={2_000} {...press} style={[styles.at, { left: helmet.x - 170 * helmet.k, top, width: 340 * helmet.k, height: frame.base - top - 10 }]} />
    </View>
  );
}

function HelmetTurn({ scene, layout, person, words, card, seen, first }: Omit<LookProps, "press" | "label">) {
  const { calm, still } = scene;
  const { helmet } = layout;
  const open = card !== null;
  const by = HELMET.top * helmet.k + 30;
  const enter = useClock(SURFACE, calm || first);
  const fidget = useSharedValue(FIDGET);
  useIdle(fidget, !still && !open && !seen, { length: FIDGET, first: 2_600, every: 4_200, times: 4 });
  const keys = useMemo(() => surfaces(by), [by]);
  const was = useRef(false);
  useLayoutEffect(() => {
    if (open !== was.current) haptic.select();
    was.current = open;
  }, [open]);
  return (
    <Animated.View entering={calm && !first ? FadeIn.duration(150) : undefined} exiting={calm ? undefined : dives(by)} style={StyleSheet.absoluteFill} pointerEvents="none">
      {seen || open ? null : (
        <Animated.View entering={first ? undefined : FadeIn.duration(150).delay(calm ? 0 : 220)} style={[styles.at, { left: layout.words.x, top: layout.words.y + (layout.words.height - words.height) / 2 }]}>
          <Lines words={words} width={layout.words.width} />
        </Animated.View>
      )}
      {card ? <Beam scene={scene} layout={layout} card={card} /> : null}
      <View style={[styles.point, { left: helmet.x, top: helmet.y }]}>
        <Part clock={enter} keys={keys} style={styles.point}>
          <Part clock={fidget} keys={FIDGETS} style={styles.point}>
            <Part clock={fidget} keys={open ? SUNK : REST} style={styles.point}>
              <Worn person={person} k={helmet.k} on={open} />
            </Part>
          </Part>
        </Part>
      </View>
    </Animated.View>
  );
}

function Worn({ person, k, on }: { person: Person; k: number; on: boolean }) {
  return (
    <>
      <Helmet id={person.id} name={person.name} k={k} />
      <View style={[styles.point, { top: -HELMET.lens * k }]}>
        <Lamp on={on} k={k} />
      </View>
    </>
  );
}

/** Cut the moment the finger leaves: it is taken off the screen, not faded. */
function Beam({ scene, layout, card }: { scene: Scene; layout: LookLayout; card: SecretCard }) {
  const { calm, frame } = scene;
  const clock = useClock(LIGHT, calm);
  const lens = lensOf(layout.helmet);
  const keys = useMemo(() => lights(0), []);
  return (
    <Animated.View entering={calm ? FadeIn.duration(150) : undefined} style={[styles.point, { left: lens.x, top: lens.y }]} pointerEvents="none">
      <Part clock={clock} keys={keys} style={styles.point}>
        <Light disc={layout.disc} from={[layout.helmet]} at={lens} />
        <View style={[styles.at, { left: layout.words.x - lens.x, top: layout.words.y - lens.y }]}>
          <InLight box={layout.words} words={card.word} top={card.top} scale={Math.max(1, frame.scale)} />
        </View>
      </Part>
    </Animated.View>
  );
}

interface TalkProps {
  scene: Scene;
  layout: TalkLayout;
  seconds: number;
  roundKey: string;
  paused: boolean;
  words: Sentence;
  label: string;
}

/** The talk: something under the ground pulls the carrot down. When it is gone, time is up. */
export function Talk({ scene, layout, seconds, roundKey, paused, words, label }: TalkProps) {
  const { frame, calm, still } = scene;
  const { carrot, soil, sink, figure } = layout;
  const left = useRoundTimer(seconds, roundKey, paused);
  const count = Math.ceil(left / 1000);
  const enter = useClock(SPROUT, calm);
  const down = seconds > 0 ? (1 - count / seconds) * sink : 0;
  const jerk = useSharedValue(JERK);
  const from = useRef(down);
  const [move, setMove] = useState({ from: down, to: down });
  if (move.to !== down) setMove({ from: move.to, to: down });
  useLayoutEffect(() => {
    if (from.current === down) return;
    from.current = down;
    if (calm) jerk.value = JERK;
    else run(jerk, JERK);
  }, [down]);
  const pull = useSharedValue(JERK);
  useIdle(pull, !still && seconds === 0, { length: JERK, first: 2_200, every: 2_600, times: 8 });
  const keys = useMemo(() => ({ sprouts: sprouts(sink), soil: soilRises(frame.base - soil + 60), pulled: jerks(0, 0, 1) }), [layout]);
  const jerked = useMemo(() => jerks(move.from, move.to, count % 2 ? 1 : -1), [move]);
  const size = seconds > 0 ? Math.min(figure.size, fitSize("000", "numeral", figure.size, frame.width * 0.42)) : 0;
  return (
    <Animated.View entering={calm ? FadeIn.duration(150) : undefined} exiting={calm ? undefined : LEAVE.down} style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={[styles.at, { left: layout.words.x, top: layout.words.y }]}>
        <Lines words={words} width={layout.words.width} left={frame.wide} />
      </View>
      <View style={[styles.point, { top: soil - 6 }]}>
        <Part clock={enter} keys={keys.soil} style={styles.point}>
          <Lawn width={frame.width} height={frame.base - soil + 6} />
        </Part>
      </View>
      <View style={[styles.at, { left: 0, top: 0, width: frame.width, height: soil + 20, overflow: "hidden" }]}>
        <View style={[styles.point, { left: carrot.x, top: carrot.top }]}>
          <Part clock={enter} keys={keys.sprouts} style={styles.point}>
            <Part clock={jerk} keys={jerked} style={styles.point}>
              <Part clock={pull} keys={keys.pulled} style={styles.point}>
                <Carrot width={carrot.width} height={carrot.height} />
              </Part>
            </Part>
          </Part>
        </View>
      </View>
      <View style={[styles.point, { left: carrot.x, top: soil }]}>
        <Part clock={enter} keys={keys.soil} style={styles.point}>
          <Bed half={carrot.width * 0.95} />
        </Part>
      </View>
      {seconds > 0 ? (
        <View style={[styles.at, { left: figure.x - size, top: figure.y - size * 0.5 }]} accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: seconds, now: count }}>
          {picture(size * 2, size, null, T(size, size * 0.84, String(count), "numeral", size, count <= 10 ? "#FFB3A5" : paint.cream, "middle"))}
        </View>
      ) : null}
    </Animated.View>
  );
}

interface GardenProps {
  scene: Scene;
  layout: GardenLayout;
  people: readonly Person[];
  /** Voted out: their hole stays where they were. */
  out: readonly string[];
}

function Plot({ layout, index, person, dug }: { layout: GardenLayout; index: number; person: Person; dug: boolean }) {
  const cell = layout.cells[index]!;
  const { sign, hill } = layout;
  const across = Math.min(cell.width - 10, layout.plank);
  const over = (cell.height - sign - hill + 4) / 2;
  const mound = across * 0.86;
  const earth = <View style={[styles.at, { left: (cell.width - mound) / 2, top: over + sign - 6 }]}>{dug ? <Pit width={mound} height={hill} /> : <Hill width={mound} height={hill} />}</View>;
  if (dug) return earth;
  return (
    <>
      <View style={[styles.point, { left: cell.width / 2, top: over + sign / 2, transform: [{ rotate: `${[-1.6, 1.4, 0.6, -1][index % 4]!}deg` }] }]}>
        <Sign id={person.id} name={person.name} width={across} height={sign} size={signName(person.name, { ...cell, width: across + 6 }, sign)} stake={14} />
      </View>
      {earth}
    </>
  );
}

/** The vote: a molehill and a sign each, and one shovel. */
export function Garden({ scene, layout, people, out, held, onPick }: GardenProps & { held: boolean; onPick: (id: string) => void }) {
  const { frame, calm } = scene;
  const enter = useClock(GARDEN, calm);
  const keys = useMemo(() => ({ field: soilRises(frame.room), plots: people.map((_, i) => planted(i)) }), [frame.room, people.length]);
  const { cells, shovel } = layout;
  return (
    <Animated.View entering={calm ? FadeIn.duration(150) : undefined} style={StyleSheet.absoluteFill}>
      <Part clock={enter} keys={keys.field} style={StyleSheet.absoluteFill}>
        <Tool shovel={shovel} />
        <Field width={frame.width} base={frame.base} layout={layout} />
      </Part>
      {people.map((person, i) => {
        const cell = cells[i]!;
        const dug = out.includes(person.id);
        const box = { left: cell.x, top: cell.y, width: cell.width, height: cell.height };
        if (dug)
          return (
            <View key={person.id} style={[styles.at, box]} pointerEvents="none">
              <Part clock={enter} keys={keys.plots[i]!} style={{ width: cell.width, height: cell.height }}>
                <Plot layout={layout} index={i} person={person} dug />
              </Part>
            </View>
          );
        return (
          <Pressable key={person.id} accessibilityRole="button" accessibilityLabel={person.name} accessibilityState={{ disabled: held }} disabled={held} onPress={() => onPick(person.id)} style={[styles.at, box]}>
            {({ pressed }) => (
              <View style={{ transform: [{ translateY: pressed ? 4 : 0 }] }}>
                <Part clock={enter} keys={keys.plots[i]!} style={{ width: cell.width, height: cell.height }}>
                  <Plot layout={layout} index={i} person={person} dug={false} />
                </Part>
              </View>
            )}
          </Pressable>
        );
      })}
    </Animated.View>
  );
}

const Tool = ({ shovel }: { shovel: GardenLayout["shovel"] }) =>
  shovel ? (
    <View style={[styles.point, { left: shovel.x, top: shovel.y, transform: [{ rotate: "72deg" }] }]}>
      <Shovel k={shovel.k} />
    </View>
  ) : null;

interface DigProps {
  scene: Scene;
  layout: DigLayout;
  garden: GardenLayout;
  people: readonly Person[];
  /** Voted out before this one. */
  out: readonly string[];
  accused: Person;
  isMole: boolean;
  /** The round is over: these two are out, with the two words of the round. */
  moles: readonly Person[] | null;
  danger: boolean;
  title: string;
  sub?: string;
  note?: readonly string[];
}

/** The accusation: the shovel digs somebody out. A mole, or a boot. Mounted from the vote to what comes next. */
export function Dig({ scene, layout, garden, people, out, accused, isMole, moles, danger, title, sub, note }: DigProps) {
  const { frame, calm, still } = scene;
  const { disc, helmets, mound, middle, across, sign, boot } = layout;
  const clock = useClock(DIG.length, calm);
  const { after } = useTimers<"swept">();
  const [digging, setDigging] = useState(!calm);
  useEffect(() => {
    if (!calm) after("swept", DIG.length, () => setDigging(false));
  }, []);
  const wave = useSharedValue(WAVE);
  const shown = moles ?? (isMole ? [accused] : []);
  useIdle(wave, !still && shown.length > 0, { length: WAVE, first: DIG.length + 1_000, every: 3_400, times: 4 });
  const boot_ = shown.length === 0;
  const lens = { x: helmets.reduce((sum, s) => sum + s.x, 0) / helmets.length, y: lensOf(helmets[0]!).y };
  const big = Math.max(1, frame.scale);
  const chosen = people.findIndex((p) => p.id === accused.id);
  const signY = sign.y + sign.height / 2;
  const signX = boot_ ? sign.x + sign.width / 2 : middle;
  const by = HELMET.top * (helmets[0]?.k ?? 1) + 60;
  const keys = useMemo(
    () => ({
      garden: gardenFalls(frame.height - garden.grass + 40),
      mound: moundRises(frame.base - mound + 60),
      sign: signStands(frame.base - signY, !boot_),
      shovel: digs(frame.height, frame.width),
      light: lights(DIG.light),
      title: slams(DIG.title),
      note: noteLands(DIG.note),
      boot: bootLands(by),
      pops: helmets.map((_, i) => popsOut(DIG.out + i * 40, by)),
      grips: [0, 1, 2, 3].map(grips),
      waves: [0, 1, 2, 3].map(waves),
      clods: CLODS.map((_, i) => thrown(i, frame.height * 0.6)),
    }),
    [layout, garden, boot_],
  );
  const shout = useMemo(() => bigWords(title, across - 28, Math.min(sign.y - 18, boot.y - 206 * boot.k - 8, frame.head + 162 * big) - frame.head, 70 * big, 2), [title, layout]);
  const signSize = fitSize(accused.name, "numeral", sign.height * 0.76, sign.width - 26);
  const written = useMemo(() => {
    if (!note || !layout.note) return null;
    const room = layout.note.width - 40;
    return Math.min(22 * big, layout.note.height / 3.3, ...note.map((line) => fitSize(line, "title", 24 * big, room)));
  }, [note, layout]);
  const paw = Math.min(1.06 * big, (helmets[0]?.k ?? 1) * 1.08);
  return (
    <Animated.View entering={calm ? FadeIn.duration(150) : undefined} exiting={calm ? undefined : LEAVE.down} style={StyleSheet.absoluteFill} pointerEvents="none">
      {boot_ ? (
        <View style={[styles.point, { left: middle, top: frame.head + 12 + (shout.lines.length * shout.pitch) / 2 }]}>
          <Part clock={clock} keys={keys.title} style={styles.point}>
            <View style={[styles.at, { left: -(across - 28) / 2, top: -(shout.lines.length * shout.pitch) / 2 }]}>
              {picture(across - 28, shout.lines.length * shout.pitch + shout.size * 0.2, null, ...shout.lines.map((line, i) => T((across - 28) / 2, shout.size * 0.8 + i * shout.pitch, line, "numeral", shout.size, paint.cream, "middle")))}
            </View>
          </Part>
        </View>
      ) : (
        <View style={[styles.point, { left: lens.x, top: lens.y }]}>
          <Part clock={clock} keys={keys.light} style={styles.point}>
            <Light disc={disc} from={helmets} at={lens} danger={danger} />
            <View style={[styles.at, { left: layout.words.x - lens.x, top: layout.words.y - lens.y }]}>
              <InLight box={layout.words} words={title} sub={disc.ry < 50 ? undefined : sub} scale={big} />
            </View>
          </Part>
        </View>
      )}
      {shown.map((person, i) => {
        const spot = helmets[i] as Spot;
        return (
          <View key={person.id} style={[styles.point, { left: spot.x, top: spot.y }]}>
            <Part clock={clock} keys={keys.pops[i]!} style={styles.point}>
              <Worn person={person} k={spot.k} on />
            </Part>
          </View>
        );
      })}
      {boot_ ? (
        <View style={[styles.point, { left: boot.x, top: boot.y }]}>
          <Part clock={clock} keys={keys.boot} style={styles.point}>
            <Boot id={accused.id} k={boot.k} />
          </Part>
        </View>
      ) : null}
      {boot_ || digging ? (
        <View style={[styles.point, { left: signX, top: signY + sign.height / 2 + 60 }]}>
          <Part clock={clock} keys={keys.sign} style={styles.point}>
            <View style={[styles.point, { top: -sign.height / 2 - 60 }]}>
              <Sign id={accused.id} name={accused.name} width={sign.width} height={sign.height} size={signSize} stake={mound - signY - sign.height / 2 + 50} />
            </View>
          </Part>
        </View>
      ) : null}
      {digging ? (
        <View style={[styles.point, { left: middle, top: mound + 66 * big }]}>
          <Part clock={clock} keys={keys.shovel} style={styles.point}>
            <Shovel k={Math.min(big, (frame.room * 0.8) / 380)} />
          </Part>
        </View>
      ) : null}
      <View style={[styles.point, { top: mound }]}>
        <Part clock={clock} keys={keys.mound} style={styles.point}>
          <Mound width={frame.width} y={mound} base={frame.base} />
        </Part>
      </View>
      {shown.flatMap((person, i) =>
        ([-1, 1] as const).map((side, j) => {
          const spot = helmets[i] as Spot;
          const n = i * 2 + j;
          return (
            <View key={`${person.id}${side}`} style={[styles.point, { left: spot.x + side * 132 * spot.k * (shown.length > 1 ? 0.76 : 1), top: mound + 8 * paw }]}>
              <Part clock={clock} keys={keys.grips[n]!} style={styles.point}>
                <Part clock={wave} keys={keys.waves[n]!} style={styles.point}>
                  <Paw side={side} k={paw} />
                </Part>
              </Part>
            </View>
          );
        }),
      )}
      {written && layout.note && note ? (
        <View style={[styles.at, { left: layout.note.x, top: layout.note.y }]}>
          <Part clock={clock} keys={keys.note} style={{ width: layout.note.width, height: layout.note.height }}>
            <Note width={layout.note.width} height={layout.note.height} lines={note} size={written} />
          </Part>
        </View>
      ) : null}
      {digging ? (
        <>
          {CLODS.map((_, i) => (
            <View key={i} style={[styles.point, { left: middle, top: mound + 20 }]}>
              <Part clock={clock} keys={keys.clods[i]!} style={styles.point}>
                <Clod i={i} />
              </Part>
            </View>
          ))}
          <Part clock={clock} keys={keys.garden} style={StyleSheet.absoluteFill}>
            <Tool shovel={garden.shovel} />
            <Field width={frame.width} base={frame.base} layout={garden} />
            {people.map((person, i) => {
              const cell = garden.cells[i]!;
              return (
                <View key={person.id} style={[styles.at, { left: cell.x, top: cell.y }]}>
                  <Part clock={clock} keys={i === chosen ? signPressed : REST} style={{ width: cell.width, height: cell.height }}>
                    <Plot layout={garden} index={i} person={person} dug={out.includes(person.id)} />
                  </Part>
                </View>
              );
            })}
          </Part>
        </>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  point: { position: "absolute", width: 0, height: 0 },
  at: { position: "absolute" },
});
