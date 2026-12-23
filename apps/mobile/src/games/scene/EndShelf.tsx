import { useEffect, useMemo, useState, type ReactNode } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useSharedValue, type AnimatedStyle, type SharedValue } from "react-native-reanimated";
import { joinNames } from "@crew/units";
import { useGameT, type GamePluralKey } from "../i18n";
import type { GameEnd } from "../ui/gameEnd";
import { play } from "./clock";
import { paint, personTones, type PersonTones } from "./colours";
import type { SceneFrame } from "./frame";
import { later, type Key } from "./keys";
import { FONT, fitSize } from "./metrics";
import { Part } from "./Part";
import { shelves, type ShelfSpec } from "./shelf";

/** Beyond three names a record is nobody's. */
const RECORD_NAMES = 3;
const FALL: readonly Key[] = [
  { at: 0, y: -46, o: 0 },
  { at: 50, y: -30, o: 1, ease: "fall" },
  { at: 200, y: 2 },
  { at: 250, y: 0 },
];
const APART = 24;

export interface ShelfEntry {
  id: string;
  name: string;
  count: string;
  tones: PersonTones;
  /** Took the most, and something. */
  hot: boolean;
  index: number;
  /** One unit of the drawing, in px. */
  unit: number;
}

/** What each game puts on its shelf: one object per player, drawn around the point where it stands. */
export interface ShelfObject extends ShelfSpec {
  draw: (entry: ShelfEntry) => ReactNode;
}

export type ShelfFrame = Pick<SceneFrame, "width" | "height" | "head" | "base" | "scale">;

interface Props {
  end: GameEnd;
  frame: ShelfFrame;
  object: ShelfObject;
  /** Tally behind the record of this game: everyone who ties is named. */
  record: { tally: Readonly<Record<string, number>>; key: GamePluralKey } | null;
  notEnough: boolean;
  calm: boolean;
  /** For a game that brings its whole shelf in at once. Otherwise the objects fall one after the other. */
  arrival?: StyleProp<AnimatedStyle<ViewStyle>>;
}

/** The end of a game: a shelf of its objects, one per player, as big as their penalties. */
export function EndShelf({ end, frame, object, record, notEnough, calm, arrival }: Props) {
  const g = useGameT();
  const { width, head, base, height, scale } = frame;
  const [textHeight, setTextHeight] = useState(0);
  const { ranking, winner, finished, takeoverBy } = end;
  const list = [...ranking].sort((a, b) => b.penalties - a.penalties);
  const most = list[0]?.penalties ?? 0;
  const tones = personTones(list[0]?.player.id ?? "");
  const clock = useSharedValue(0);
  const ready = textHeight > 0;
  useEffect(() => {
    if (ready) play(clock, 250 + APART * list.length, calm || arrival !== undefined);
  }, [ready]);

  const best = record ? Math.max(0, ...ranking.map((r) => record.tally[r.player.id] ?? 0)) : 0;
  const holders = record && best > 0 ? ranking.filter((r) => record.tally[r.player.id] === best).map((r) => r.player.name) : [];
  const recordLine = record && holders.length > 0 && holders.length <= RECORD_NAMES ? g.plural(record.key, best, { name: joinNames(holders, g.language) }) : null;
  const title = finished && winner ? g.t("end.winner", { name: winner.name }) : g.t("end.title");
  const lines = [notEnough ? g.t("end.notEnough") : takeoverBy ? g.t("end.takeover", { name: takeoverBy }) : finished && !winner ? g.t("end.noWinner") : null, notEnough ? null : recordLine]
    .filter((line): line is string => line !== null)
    // A number never ends a line without what it counts.
    .map((line) => line.replace(/(\d) /g, "$1\u00a0"));

  const top = head + textHeight + 8;
  const rows = ready ? shelves(list.map((r) => r.penalties), width, top, base - top - 10, object) : [];
  return (
    <Animated.View style={[StyleSheet.absoluteFill, arrival]} pointerEvents="none">
      <View style={[styles.words, { top: head }]} onLayout={(event) => setTextHeight(event.nativeEvent.layout.height)}>
        <Text accessibilityRole="header" style={[styles.title, { fontSize: fitSize(title, "numeral", Math.min(58 * scale, 84), Math.min(width, 700) - 36) }]} numberOfLines={1} allowFontScaling={false}>
          {title}
        </Text>
        {lines.map((line) => (
          <Text key={line} style={styles.line} accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.2}>
            {line}
          </Text>
        ))}
        <Text style={styles.unit} maxFontSizeMultiplier={1.15}>
          {g.t("end.taken")}
        </Text>
      </View>
      {rows.map((row, i) => (
        <View key={row.y} style={[styles.board, { top: row.y - 1, height: i === rows.length - 1 ? height - row.y : 18, backgroundColor: tones.floor }]} />
      ))}
      {rows.flatMap((row) =>
        row.items.map(({ index, x, unit }) => {
          const { player, penalties } = list[index]!;
          return (
            <View key={player.id} accessible accessibilityLabel={`${player.name}: ${g.plural("shell.penalties", penalties)}`} style={[styles.object, { left: x, top: row.y + 2 }]}>
              <Falling clock={clock} index={index} skip={arrival !== undefined}>
                {object.draw({ id: player.id, name: player.name, count: String(penalties), tones: personTones(player.id), hot: penalties > 0 && penalties === most, index, unit })}
              </Falling>
            </View>
          );
        }),
      )}
    </Animated.View>
  );
}

function Falling({ clock, index, skip, children }: { clock: SharedValue<number>; index: number; skip: boolean; children: ReactNode }) {
  const keys = useMemo(() => later(FALL, APART * index), [index]);
  if (skip) return <>{children}</>;
  return (
    <Part clock={clock} keys={keys}>
      {children}
    </Part>
  );
}

const styles = StyleSheet.create({
  words: { position: "absolute", left: 18, right: 18, paddingTop: 4 },
  title: { fontFamily: FONT.numeral, color: paint.cream },
  line: { fontFamily: FONT.title, fontSize: 20, lineHeight: 25, color: paint.cream, marginTop: 4 },
  unit: { fontFamily: FONT.body, fontSize: 16, lineHeight: 21, color: paint.cream, marginTop: 6 },
  board: { position: "absolute", left: 0, right: 0, borderTopWidth: 5, borderTopColor: paint.ink },
  object: { position: "absolute", width: 0, height: 0 },
});
