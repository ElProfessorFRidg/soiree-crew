import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { joinNames } from "@crew/units";
import { useGameT } from "../../i18n";
import type { GameEnd } from "../../ui/gameEnd";
import { paint, personTones } from "../colours";
import { FONT, fitSize } from "../metrics";
import { seg } from "../shapes";
import { MiniBomb } from "./BombArt";
import type { BombLayout } from "./layout";
import { TIMES } from "./motion";
import { miniBox, shelves } from "./shelf";
import type { BombMotion } from "./useBombMotion";

/** Beyond three names a record is nobody's. */
const RECORD_NAMES = 3;

interface Props {
  end: GameEnd;
  /** Best streak of each player, for the record: everyone who ties is named. */
  streaks: Readonly<Record<string, number>>;
  notEnough: boolean;
  layout: BombLayout;
  motion: BombMotion;
  calm: boolean;
}

/** The end of the game: a shelf of bombs, one per player, as big as their penalties. Whoever took the most is still hot. */
export function BombShelf({ end, streaks, notEnough, layout, motion: m, calm }: Props) {
  const g = useGameT();
  const { width, head, boomBase, height } = layout;
  const [textHeight, setTextHeight] = useState(0);
  const { ranking, winner, finished, takeoverBy } = end;
  const list = [...ranking].sort((a, b) => b.penalties - a.penalties);
  const most = list[0]?.penalties ?? 0;
  const tones = personTones(list[0]?.player.id ?? "");

  const best = Math.max(0, ...ranking.map((r) => streaks[r.player.id] ?? 0));
  const holders = best > 0 ? ranking.filter((r) => streaks[r.player.id] === best).map((r) => r.player.name) : [];
  const record = holders.length > 0 && holders.length <= RECORD_NAMES ? g.plural("records.fuse", best, { name: joinNames(holders, g.language) }) : null;
  const title = finished && winner ? g.t("end.winner", { name: winner.name }) : g.t("end.title");
  const lines = [notEnough ? g.t("end.notEnough") : takeoverBy ? g.t("end.takeover", { name: takeoverBy }) : finished && !winner ? g.t("end.noWinner") : null, notEnough ? null : record]
    .filter((line): line is string => line !== null)
    // A number never ends a line without what it counts.
    .map((line) => line.replace(/(\d) /g, "$1\u00a0"));

  const enter = useAnimatedStyle(() => {
    const u = m.leave.value < 0 ? 1 : seg(m.leave.value, 0, TIMES.leave);
    return calm ? { opacity: u, transform: [{ translateX: 0 }] } : { opacity: 1, transform: [{ translateX: -width * 1.12 * (1 - u) * (1 - u) }] };
  });

  const top = head + textHeight + 8;
  const rows = textHeight ? shelves(list.map((r) => r.penalties), width, top, boomBase - top - 10) : [];
  return (
    <Animated.View style={[StyleSheet.absoluteFill, enter]} pointerEvents="none">
      <View style={[styles.words, { top: head }]} onLayout={(event) => setTextHeight(event.nativeEvent.layout.height)}>
        <Text accessibilityRole="header" style={[styles.title, { fontSize: fitSize(title, "numeral", Math.min(58 * layout.scale, 84), Math.min(width, 700) - 36) }]} numberOfLines={1} allowFontScaling={false}>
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
        row.items.map(({ index, x, radius }) => {
          const entry = list[index]!;
          const box = miniBox(radius);
          return (
            <View key={entry.player.id} accessible accessibilityLabel={`${entry.player.name}: ${g.plural("shell.penalties", entry.penalties)}`} style={[styles.bomb, { left: x - box.width / 2, top: row.y + 3 - box.height * (404 / 410) }]}>
              <MiniBomb id={`End${index}`} name={entry.player.name} tones={personTones(entry.player.id)} radius={radius} count={String(entry.penalties)} hot={entry.penalties > 0 && entry.penalties === most} />
            </View>
          );
        }),
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  words: { position: "absolute", left: 18, right: 18, paddingTop: 4 },
  title: { fontFamily: FONT.numeral, color: paint.cream },
  line: { fontFamily: FONT.title, fontSize: 20, lineHeight: 25, color: paint.cream, marginTop: 4 },
  unit: { fontFamily: FONT.body, fontSize: 16, lineHeight: 21, color: paint.cream, marginTop: 6 },
  board: { position: "absolute", left: 0, right: 0, borderTopWidth: 5, borderTopColor: paint.ink },
  bomb: { position: "absolute" },
});
