import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, { FadeInDown, useSharedValue } from "react-native-reanimated";
import type { GribouilleView, Picture } from "@crew/games";
import { inputText } from "@/ui/inputText";
import { run } from "../clock";
import { paint, personTones } from "../colours";
import { picture, T } from "../draw";
import { secondaryWidth, SinkButton } from "../Dock";
import { DOCK_WIDTH } from "../frame";
import { LEAVE } from "../leave";
import { FONT, fitSize, textWidth } from "../metrics";
import { Part } from "../Part";
import type { Person } from "../safe/Safes";
import { Lines } from "../secret/Lines";
import { sentence } from "../sentence";
import { useClock } from "../useClock";
import { useMoves } from "../useMoves";
import type { Scene } from "../useScene";
import { Words } from "../Words";
import type { Box, DrawLayout } from "./layout";
import { PadBody, Pencil, Plank, Rings, ScorePencil, SHEET, Stamp, Stub } from "./PencilArt";
import { Pinned } from "./Pads";
import { nameRoom, STUB, type LobbyLayout, type RevealLayout, type ScoresLayout } from "./room";
import { ARRIVE, BAND, bandLands, gainRises, NO, padComes, pencilComes, REVEAL, saysNo, SCORES, scoreSlides, STAMP, stampFalls, wordComes } from "./steps";

/** A pad with something written on it. */
export function Pad({ box, children }: { box: Box; children?: ReactNode }) {
  return (
    <View style={[styles.at, { left: box.x, top: box.y, width: box.width, height: box.height }]} pointerEvents="box-none">
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <PadBody width={box.width} height={box.height} />
      </View>
      {children}
      <View style={styles.at} pointerEvents="none">
        <Rings width={box.width} />
      </View>
    </View>
  );
}

// ---- on paper: a choice, and the code

interface ChoiceProps<V extends string | number> {
  label: string;
  /** Written beside it when what is chosen does not say it. */
  shown?: boolean;
  value: V;
  items: readonly { value: V; label: string }[];
  height: number;
  width: number;
  onChange: (value: V) => void;
}

/** One of two or three, in ink on paper. */
export function PaperChoice<V extends string | number>({ label, shown = false, value, items, height, width, onChange }: ChoiceProps<V>) {
  const each = (shown ? Math.max(48 * items.length, width * 0.52) : width) / items.length;
  const size = Math.min(18, ...items.map((item) => fitSize(item.label, "bold", 18, each - 16)));
  return (
    <View style={[styles.asked, { width }]}>
      {shown ? <Text style={[styles.paperTitle, styles.shrinks]} numberOfLines={2}>{label}</Text> : null}
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.choice, { height, width: each * items.length }]}>
        {items.map((item, i) => {
          const on = item.value === value;
          return (
            <Pressable key={item.value} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={item.label} onPress={() => onChange(item.value)} style={({ pressed }) => [styles.option, i > 0 && styles.between, { backgroundColor: on ? paint.ink : pressed ? paint.creamShade : SHEET }]}>
              <Text style={{ fontFamily: FONT.bold, fontSize: size, color: on ? paint.cream : paint.ink }} numberOfLines={1} maxFontSizeMultiplier={1.1}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

interface CodeProps {
  label: string;
  hint: string;
  value: string;
  length: number;
  cell: number;
  busy: boolean;
  /** Counts the times the code was refused. */
  refused: number;
  calm: boolean;
  onChange: (code: string) => void;
}

/** A box for each letter. The last one sends it. */
export function CodeBoxes({ label, hint, value, length, cell, busy, refused, calm, onChange }: CodeProps) {
  const [focused, setFocused] = useState(false);
  const shake = useSharedValue(NO);
  useEffect(() => {
    if (refused > 0 && !calm) run(shake, NO);
  }, [refused]);
  const height = cell * 1.08;
  return (
    <View style={styles.block}>
      <Text style={styles.paperTitle}>{label}</Text>
      <View style={{ height, width: length * cell + (length - 1) * 10, alignSelf: "center" }}>
        <Part clock={shake} keys={saysNo} style={StyleSheet.absoluteFill}>
          <View style={[styles.cells, busy && styles.dim]}>
            {Array.from({ length }, (_, i) => {
              const next = focused && i === Math.min(value.length, length - 1);
              return (
                <View key={i} style={[styles.cell, { width: cell, height, borderColor: paint.ink, backgroundColor: next ? "#FBE3B4" : "#FFFBF0" }]}>
                  <Text style={{ fontFamily: FONT.numeral, fontSize: cell * 0.76, lineHeight: cell * 0.9, color: paint.ink }} allowFontScaling={false}>
                    {value[i] ?? ""}
                  </Text>
                </View>
              );
            })}
          </View>
        </Part>
        <TextInput
          value={value}
          onChangeText={(text) => onChange(text.toUpperCase().replace(/[^A-Z]/g, "").slice(0, length))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          editable={!busy}
          accessibilityLabel={label}
          accessibilityHint={hint}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          spellCheck={false}
          caretHidden
          contextMenuHidden={false}
          returnKeyType="go"
          style={[StyleSheet.absoluteFill, styles.hidden]}
        />
      </View>
    </View>
  );
}

// ---- waiting for everybody

interface LobbyProps {
  scene: Scene;
  layout: LobbyLayout;
  code: string;
  codeLabel: string;
  /** Two lines take turns: what this room is, and "copied". */
  info: string;
  onCopy: () => void;
  people: readonly (Person & { away: boolean })[];
  awayLabel: string;
}

/** The code, as large as it can be read across a table, and a pencil for everybody who has come. */
export function Lobby({ scene, layout, code, codeLabel, info, onCopy, people, awayLabel }: LobbyProps) {
  const { calm, frame } = scene;
  const { pad, info: line, pencils } = layout;
  const [early] = useState(() => new Set(people.map((p) => p.id)));
  const words = useMemo(() => sentence(info, "title", line.width, line.height, 20 * Math.max(1, frame.scale), 14), [info, line.width, line.height, frame.scale]);
  const spread = layout.code * 0.05;
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={codeLabel} onPress={onCopy} style={[styles.at, { left: pad.x, top: pad.y, width: pad.width, height: pad.height }]}>
        {({ pressed }) => (
          <View style={[StyleSheet.absoluteFill, { transform: [{ scale: pressed && !calm ? 0.97 : 1 }] }]}>
            <Pad box={{ x: 0, y: 0, width: pad.width, height: pad.height }}>
              <View style={styles.at}>{picture(pad.width, pad.height, null, ...[...code].map((letter, i) => {
                const width = textWidth(code, "numeral", layout.code) + spread * (code.length - 1);
                const x = (pad.width - width) / 2 + textWidth(code.slice(0, i), "numeral", layout.code) + i * spread;
                return T(x, 14 + (pad.height - 34) / 2 + layout.code * 0.355, letter, "numeral", layout.code);
              }))}</View>
            </Pad>
          </View>
        )}
      </Pressable>
      <View style={[styles.at, { left: line.x, top: line.y }]} accessible accessibilityLiveRegion="polite" accessibilityLabel={info}>
        <Lines words={words} width={line.width} />
      </View>
      {people.map((person, i) => (
        <LobbyPencil key={person.id} scene={scene} person={person} box={{ x: pencils.x, y: pencils.y + i * (pencils.thick + pencils.gap), width: pencils.length, height: pencils.thick }} delay={early.has(person.id) ? i * 50 : 0} awayLabel={awayLabel} />
      ))}
    </>
  );
}

const LobbyPencil = memo(function LobbyPencil({ scene, person, box, delay, awayLabel }: { scene: Scene; person: Person & { away: boolean }; box: Box; delay: number; awayLabel: string }) {
  const { calm, frame } = scene;
  const clock = useClock(ARRIVE + delay, calm);
  const [keys] = useState(() => pencilComes(frame.width * 1.1, 0).map((key) => ({ ...key, at: key.at - 120 + delay })));
  const moved = useMoves(box, calm);
  const size = Math.min(20, box.height * 0.5);
  return (
    <Animated.View exiting={calm ? undefined : LEAVE.right} style={[styles.at, { left: box.x, top: box.y, width: box.width, height: box.height }]} accessible accessibilityLabel={person.away ? `${person.name}, ${awayLabel}` : person.name}>
      <Animated.View style={moved}>
        <Part clock={clock} keys={keys} style={{ width: box.width, height: box.height }}>
          {person.away ? (
            <>
              <View style={styles.away}>
                <Stub id={person.id} length={box.width} thick={box.height} name={person.name} />
              </View>
              <Text style={[styles.at, { left: box.width * STUB + box.height * 0.55, top: box.height / 2 - size * 0.65, fontFamily: FONT.bold, fontSize: size, lineHeight: size * 1.3, color: paint.cream }]} numberOfLines={1} allowFontScaling={false}>
                {awayLabel}
              </Text>
            </>
          ) : (
            <Pencil id={person.id} length={box.width} thick={box.height} name={person.name} room={nameRoom(box.width, box.height)} />
          )}
        </Part>
      </Animated.View>
    </Animated.View>
  );
});

/** The connection is gone: said on top of whatever is on the screen, which keeps going. */
export function Cut({ scene, text }: { scene: Scene; text: string }) {
  const { frame, calm } = scene;
  const width = Math.min(frame.width - 20, 520);
  const size = fitSize(text, "bold", 18, width - 30);
  return (
    <Animated.View entering={calm ? undefined : FadeInDown.duration(140)} exiting={calm ? undefined : LEAVE.up} style={[styles.cut, { left: (frame.width - width) / 2, top: frame.head + 2, width }]} accessibilityLiveRegion="polite" pointerEvents="none">
      <Text style={{ fontFamily: FONT.bold, fontSize: size, color: paint.ink }} numberOfLines={1} allowFontScaling={false}>
        {text}
      </Text>
    </Animated.View>
  );
}

// ---- a turn

/** Slammed on the foot of the sheet: this phone has it. */
export function FoundBand({ scene, box, id, text }: { scene: Scene; box: Box; id: string; text: string }) {
  const clock = useClock(BAND, scene.calm);
  return (
    <View style={[styles.at, { left: box.x, top: box.y }]} pointerEvents="none">
      <Part clock={clock} keys={bandLands} style={{ width: box.width, height: box.height }}>
        <View style={styles.crooked}>
          <Plank id={id} text={text} width={box.width} height={box.height} />
        </View>
      </Part>
    </View>
  );
}

export function NearlyStamp({ sheet, text }: { scene: Scene; sheet: Box; text: string }) {
  const clock = useSharedValue(0);
  useEffect(() => run(clock, STAMP), []);
  return (
    <View style={[styles.at, { left: sheet.x + sheet.width / 2, top: sheet.y + sheet.height / 2 }]} pointerEvents="none" accessible accessibilityLiveRegion="assertive" accessibilityLabel={text}>
      <Part clock={clock} keys={stampFalls} style={styles.point}>
        <View style={[styles.point, styles.tilted]}>
          <Stamp text={text} width={Math.max(150, sheet.width * 0.86)} />
        </View>
      </Part>
    </View>
  );
}

const templated = (template: string, name: string, colour: string, rest: Record<string, string> = {}) => {
  const [before = "", after = ""] = template.split("{name}");
  const filled = Object.entries(rest).reduce((text, [key, value]) => text.replace(`{${key}}`, value), after);
  return (
    <>
      {before}
      <Text style={{ fontFamily: FONT.bold, color: colour }}>{name}</Text>
      {filled}
    </>
  );
};

interface FeedProps {
  scene: Scene;
  lines: GribouilleView["feed"];
  most: number;
  line: number;
  nameOf: (id: string) => string;
  /** Sentences with a {name}, and a {text} for a guess. */
  said: { found: string; guess: string; hidden: string };
  /** While nobody has said anything. */
  empty: string;
  /** From the top: nothing is under it. */
  hangs?: boolean;
}

/** What the others try, the last one at the bottom. */
export function Feed({ scene, lines, most, line, nameOf, said, empty, hangs = false }: FeedProps) {
  const shown = most > 0 ? lines.slice(-most) : [];
  const size = line * 0.72;
  const look = { fontFamily: FONT.body, fontSize: size, lineHeight: line, color: paint.softCream };
  if (most === 0) return null;
  return (
    <View style={[styles.feed, hangs && styles.hangs, { height: most * line }]} accessibilityLiveRegion="polite">
      {shown.length === 0 ? <Text style={look} numberOfLines={1} maxFontSizeMultiplier={1.1}>{empty}</Text> : null}
      {shown.map((entry) => (
        <Animated.View key={entry.id} entering={scene.calm ? undefined : FadeInDown.duration(140)}>
          <Text style={[look, entry.kind === "found" && styles.strong]} numberOfLines={1} maxFontSizeMultiplier={1.1}>
            {templated(entry.kind === "found" ? said.found : entry.text ? said.guess : said.hidden, nameOf(entry.userId), personTones(entry.userId).band, { text: entry.text ?? "" })}
          </Text>
        </Animated.View>
      ))}
    </View>
  );
}

interface FieldProps {
  scene: Scene;
  value: string;
  placeholder: string;
  sendLabel: string;
  height: number;
  width: number;
  busy: boolean;
  /** Counts the guesses that were wrong. */
  wrong: number;
  onChange: (text: string) => void;
  onSend: () => void;
}

/** An idea, and the button that sends it. The keyboard stays up: the next idea is never far. */
export function GuessField({ scene, value, placeholder, sendLabel, height, width, busy, wrong, onChange, onSend }: FieldProps) {
  const shake = useSharedValue(NO);
  useEffect(() => {
    if (wrong > 0 && !scene.calm) run(shake, NO);
  }, [wrong]);
  const button = Math.min(secondaryWidth(sendLabel, scene.drunk), width * 0.4);
  const room = Math.min(width, DOCK_WIDTH) - 32 - button - 10;
  return (
    <View style={styles.ask}>
      <View style={{ width: room, height: height + 4 }}>
        <Part clock={shake} keys={saysNo} style={{ width: room, height }}>
          <View style={[styles.field, { height }]} />
        </Part>
        <TextInput
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor="#5F6A65"
          accessibilityLabel={placeholder}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="send"
          maxLength={40}
          onSubmitEditing={onSend}
          submitBehavior="submit"
          selectionColor={paint.vermilion}
          style={[styles.typed, { height, width: room }]}
        />
      </View>
      <View style={{ width: button, height: height + 4, flexDirection: "row" }}>
        <SinkButton label={sendLabel} height={height} big={scene.drunk} room={button - 24} held={busy || !value.trim()} waiting={busy || !value.trim()} onPress={onSend} />
      </View>
    </View>
  );
}

/** The names of those who have it, on boards of their colour. */
export function FoundNames({ people, width, height }: { people: readonly Person[]; width: number; height: number }) {
  const room = Math.min(width, DOCK_WIDTH) - 32;
  const each = Math.min(110, (room - 6 * (people.length - 1)) / Math.max(1, people.length));
  return (
    <View style={[styles.names, { height }]}>
      {people.map((person) => (
        <Animated.View key={person.id} entering={FadeInDown.duration(140)} style={[styles.name, { width: each, height, backgroundColor: personTones(person.id).band }]}>
          <Text style={{ fontFamily: FONT.numeral, fontSize: fitSize(person.name, "numeral", height * 0.6, each - 14), color: paint.ink }} numberOfLines={1} allowFontScaling={false}>
            {person.name}
          </Text>
        </Animated.View>
      ))}
    </View>
  );
}

// ---- the turn is over

interface RevealProps {
  scene: Scene;
  board: Pick<DrawLayout, "pad" | "pencil" | "canvas">;
  layout: RevealLayout;
  picture: Picture;
  drawer: Person;
  was: string;
  reason: string;
  gains: readonly (Person & { points: number })[];
}

/** The drawing on the wall, the word under it, and what it was worth to everybody. */
export function Reveal({ scene, board, layout, picture, drawer, was, reason, gains }: RevealProps) {
  const { calm, frame } = scene;
  const clock = useClock(REVEAL.length, calm);
  // The last strokes may still come in. The next turn empties the sheet: this one leaves with its drawing.
  const live = useSyncExternalStore(picture.subscribe, picture.strokes);
  const kept = useRef(live);
  if (live.length > 0) kept.current = live;
  const words = useMemo(() => sentence(reason, "title", layout.reason.width, layout.reason.height, 25 * Math.max(1, frame.scale), 15), [reason, layout.reason, frame.scale]);
  return (
    <Animated.View exiting={calm ? undefined : LEAVE.down} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Pinned scene={scene} clock={clock} board={board} sheet={layout.sheet} strokes={kept.current} drawer={drawer} by={drawer} was={was} />
      <View style={[styles.at, { left: layout.reason.x, top: layout.reason.y }]}>
        <Part clock={clock} keys={reasonComes}>
          <Lines words={words} width={layout.reason.width} />
        </Part>
      </View>
      {gains.map((gain, i) => {
        const box = layout.gains[i];
        return box ? <Gain key={gain.id} clock={clock} index={i} box={box} gain={gain} /> : null;
      })}
    </Animated.View>
  );
}
const reasonComes = wordComes(REVEAL.reason);

const Gain = memo(function Gain({ clock, index, box, gain }: { clock: Parameters<typeof Part>[0]["clock"]; index: number; box: Box; gain: Person & { points: number } }) {
  const [keys] = useState(() => gainRises(index));
  const points = `+${gain.points}`;
  const digits = Math.min(box.height * 0.6, 40);
  const taken = textWidth(points, "numeral", digits);
  const tones = personTones(gain.id);
  return (
    <View style={[styles.at, { left: box.x, top: box.y }]}>
      <Part clock={clock} keys={keys} style={{ width: box.width, height: box.height }}>
        <View style={[styles.gain, { backgroundColor: tones.band }]}>
          <View style={[styles.gainEdge, { backgroundColor: tones.edge }]} />
          <Text style={{ fontFamily: FONT.numeral, fontSize: fitSize(gain.name, "numeral", box.height * 0.62, box.width - taken - 40), color: paint.ink }} numberOfLines={1} allowFontScaling={false}>
            {gain.name}
          </Text>
          <Text style={{ fontFamily: FONT.numeral, fontSize: digits, color: paint.ink }} allowFontScaling={false}>
            {points}
          </Text>
        </View>
      </Part>
    </View>
  );
});

// ---- the end

/** The pencils come in from the edge of the table, each as long as its score. */
export function Scores({ scene, layout, ranking }: { scene: Scene; layout: ScoresLayout; ranking: GribouilleView["ranking"] }) {
  const { calm, frame } = scene;
  const clock = useClock(SCORES, calm);
  const { title } = layout;
  return (
    <>
      <View style={[styles.at, { left: title.x, top: title.y }]} pointerEvents="none">
        <Words words={title.words} width={title.width} />
      </View>
      {ranking.map((person, i) => {
        const row = layout.rows[i];
        return row ? <Score key={person.id} clock={clock} index={i} count={ranking.length} width={frame.width} person={person} row={row} names={layout.names} /> : null;
      })}
    </>
  );
}
const Score = memo(function Score({ clock, index, count, width, person, row, names }: { clock: Parameters<typeof Part>[0]["clock"]; index: number; count: number; width: number; person: GribouilleView["ranking"][number]; row: ScoresLayout["rows"][number]; names: number }) {
  const [keys] = useState(() => scoreSlides(index, count, width));
  return (
    <View style={[styles.at, { left: 0, top: row.y, width, height: row.thick }]} pointerEvents="none" accessible accessibilityLabel={`${person.place}. ${person.name}, ${person.score}`}>
      <Part clock={clock} keys={keys} style={{ width, height: row.thick }}>
        <ScorePencil id={person.id} name={person.name} place={person.place} score={person.score} row={row} names={names} />
      </Part>
    </View>
  );
});

/** A pad that comes up from under the table, with everything on it. */
export function Comes({ scene, from, children }: { scene: Scene; /** Its top. */ from: number; children: ReactNode }) {
  const clock = useClock(ARRIVE, scene.calm);
  const [keys] = useState(() => padComes(scene.frame.height - from + 40));
  return (
    <Part clock={clock} keys={keys} style={StyleSheet.absoluteFill} live>
      {children}
    </Part>
  );
}

const styles = StyleSheet.create({
  at: { position: "absolute" },
  point: { position: "absolute", width: 0, height: 0 },
  crooked: { transform: [{ rotate: "-2deg" }] },
  tilted: { transform: [{ rotate: "-4deg" }] },
  away: { position: "absolute", opacity: 0.62 },
  block: { gap: 8 },
  paperTitle: { fontFamily: FONT.bold, fontSize: 18, lineHeight: 23, color: paint.ink },
  asked: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  shrinks: { flexShrink: 1 },
  choice: { flexDirection: "row", borderWidth: 3.5, borderColor: paint.ink, borderRadius: 12, overflow: "hidden" },
  option: { flex: 1, minWidth: 0, alignItems: "center", justifyContent: "center" },
  between: { borderLeftWidth: 3.5, borderLeftColor: paint.ink },
  cells: { flex: 1, flexDirection: "row", gap: 10 },
  cell: { borderWidth: 3.5, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  dim: { opacity: 0.55 },
  hidden: { width: "100%", height: "100%", color: "transparent", backgroundColor: "transparent", borderWidth: 0, outlineWidth: 0, ...inputText({ fontSize: 16 }), textAlign: "center" },
  cut: { position: "absolute", height: 44, borderRadius: 8, borderWidth: 3.5, borderColor: paint.ink, backgroundColor: paint.amber, alignItems: "center", justifyContent: "center" },
  feed: { paddingHorizontal: 16, justifyContent: "flex-end", overflow: "hidden" },
  hangs: { justifyContent: "flex-start" },
  strong: { fontFamily: FONT.bold, color: paint.cream },
  ask: { flexDirection: "row", gap: 10, paddingHorizontal: 16 },
  field: { borderWidth: 3.5, borderColor: paint.ink, borderRadius: 12, backgroundColor: SHEET },
  typed: { position: "absolute", paddingHorizontal: 16, color: paint.ink, backgroundColor: "transparent", borderWidth: 0, outlineWidth: 0, ...inputText({ fontSize: 20, fontFamily: "Archivo-Bold" }) },
  names: { flexDirection: "row", gap: 6, justifyContent: "center", paddingHorizontal: 16 },
  name: { borderWidth: 3, borderColor: paint.ink, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  gain: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, borderWidth: 3.5, borderColor: paint.ink, borderRadius: 8, overflow: "hidden" },
  gainEdge: { position: "absolute", left: 0, right: 0, bottom: 0, height: 6 },
});
