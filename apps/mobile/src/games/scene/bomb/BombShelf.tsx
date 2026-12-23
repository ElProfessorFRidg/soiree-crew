import { StyleSheet, View } from "react-native";
import { useAnimatedStyle } from "react-native-reanimated";
import type { GameEnd } from "../../ui/gameEnd";
import { EndShelf, type ShelfObject } from "../EndShelf";
import { seg } from "../shapes";
import { MiniBomb } from "./BombArt";
import { R } from "./geometry";
import type { BombLayout } from "./layout";
import { TIMES } from "./motion";
import type { BombMotion } from "./useBombMotion";

/** One unit is the radius of the shell; the collar stands above it. Whoever took the most is still hot. */
export const BOMB_ON_SHELF: ShelfObject = {
  wide: 2.14,
  tall: 2.32,
  draw: ({ name, tones, unit, count, hot, index }) => (
    <View style={[styles.bomb, { left: (-184 * unit) / R, top: 1 - (404 * unit) / R }]}>
      <MiniBomb id={`End${index}`} name={name} tones={tones} radius={unit} count={count} hot={hot} />
    </View>
  ),
};

interface Props {
  end: GameEnd;
  /** Best streak of each player, for the record. */
  streaks: Readonly<Record<string, number>>;
  notEnough: boolean;
  layout: BombLayout;
  motion: BombMotion;
  calm: boolean;
}

/** The shelf of the bomb rides in behind the last one. */
export function BombShelf({ end, streaks, notEnough, layout, motion: m, calm }: Props) {
  const { width } = layout;
  const arrival = useAnimatedStyle(() => {
    const u = m.leave.value < 0 ? 1 : seg(m.leave.value, 0, TIMES.leave);
    return calm ? { opacity: u, transform: [{ translateX: 0 }] } : { opacity: 1, transform: [{ translateX: -width * 1.12 * (1 - u) * (1 - u) }] };
  });
  return <EndShelf end={end} frame={{ ...layout, base: layout.boomBase }} object={BOMB_ON_SHELF} record={{ tally: streaks, key: "records.fuse" }} notEnough={notEnough} calm={calm} arrival={arrival} />;
}

const styles = StyleSheet.create({ bomb: { position: "absolute" } });
