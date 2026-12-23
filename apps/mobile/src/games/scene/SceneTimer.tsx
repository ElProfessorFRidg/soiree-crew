import { StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated";
import { scaled } from "@crew/design-tokens";
import { useGameT } from "../i18n";
import { paint } from "./colours";
import { DOCK_WIDTH } from "./Dock";
import { DOCK_LINE, type SceneFrame } from "./frame";
import { FONT } from "./metrics";
import { useRoundTimer } from "./useRoundTimer";

const BAR = 7;

/** O-47 round timer: the top edge of the dock empties, and the seconds stand on its last line. */
export function SceneTimer({ frame, seconds, roundKey, paused }: { frame: SceneFrame; seconds: number; roundKey: string | number; paused: boolean }) {
  const g = useGameT();
  const left = useRoundTimer(seconds, roundKey, paused);
  const { width, base, wide, height, bottom } = frame;
  const share = seconds > 0 ? left / (seconds * 1000) : 0;
  const ms = scaled(200);
  const fill = useAnimatedStyle(() => ({ transform: [{ translateX: withTiming((share - 1) * width, { duration: ms }) }] }), [share, ms, width]);
  if (seconds <= 0) return null;
  const done = left === 0;
  const count = Math.ceil(left / 1000);
  const side = Math.max(16, (width - DOCK_WIDTH) / 2 + 16);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={[styles.bar, { top: base - 2, width }]} accessible accessibilityRole="progressbar" accessibilityLabel={g.t("shell.timerLabel")} accessibilityValue={{ min: 0, max: seconds, now: count }}>
        <Animated.View style={[styles.fill, { backgroundColor: paint.amber }, fill]} />
      </View>
      <Text style={[styles.count, { color: done ? paint.coral : paint.cream, right: wide ? 20 : side, bottom: wide ? height - base - 62 : bottom, height: DOCK_LINE, lineHeight: DOCK_LINE }]} allowFontScaling={false}>
        {g.t("shell.timeLeft", { seconds: count })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { position: "absolute", left: 0, height: BAR, backgroundColor: paint.ink, overflow: "hidden" },
  fill: { position: "absolute", left: 0, top: 0, bottom: 2, width: "100%" },
  count: { position: "absolute", fontFamily: FONT.numeral, fontSize: 22 },
});
