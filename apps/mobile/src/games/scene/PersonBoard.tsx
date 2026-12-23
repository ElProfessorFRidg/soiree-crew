import { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInUp } from "react-native-reanimated";
import { personTones, paint } from "./colours";
import { picture, P } from "./draw";
import { FONT, fitSize, textWidth } from "./metrics";
import { chit, tumbler } from "./things";

const EDGE = 3.5;
const SINK = 4;

interface Props {
  id: string;
  name: string;
  width: number;
  height: number;
  /** Largest size of the name. */
  largest: number;
  /** What this person already has. */
  count?: number;
  /** Takes no alcohol: papers instead of glasses. */
  dry?: boolean;
  /** Chosen: the board turns to ink, with a tick. */
  on?: boolean;
  held: boolean;
  /** Whether a second tap undoes the first. */
  toggles?: boolean;
  label: string;
  calm: boolean;
  /** The name in the middle, as on the tiles it stands in for. */
  centred?: boolean;
  onPress: (id: string) => void;
}

/** A painted board with somebody's name: the way to point at a person in every game. */
export const PersonBoard = memo(function PersonBoard({ id, name, width, height, largest, count = 0, dry = false, on = false, held, toggles = false, label, calm, centred = false, onPress }: Props) {
  const tones = personTones(id);
  const pad = Math.min(14, width * 0.07);
  const icon = Math.min(30, height * 0.4);
  const figures = Math.min(42, height * 0.62);
  const taken = count > 0 ? textWidth(String(count), "numeral", figures) + icon + 16 : 0;
  const room = width - 2 * (pad + EDGE) - taken;
  const size = fitSize(name, "numeral", Math.min(height * 0.72, largest), room);
  const tick = on && room - textWidth(name, "numeral", size) > height * 0.55;
  return (
    <Pressable
      accessibilityRole={toggles ? "checkbox" : "button"}
      accessibilityLabel={label}
      accessibilityState={toggles ? { checked: on, disabled: held } : { disabled: held }}
      disabled={held}
      onPress={() => onPress(id)}
      style={{ width, height }}
    >
      {({ pressed }) => (
        <View style={[styles.board, centred && styles.centred, { paddingHorizontal: pad, backgroundColor: on ? paint.ink : tones.band, borderColor: on ? paint.cream : paint.ink, transform: [{ translateY: pressed ? SINK : 0 }] }]}>
          {on ? null : <View style={[styles.shade, { backgroundColor: tones.edge }]} />}
          <Text style={{ fontFamily: FONT.numeral, fontSize: size, lineHeight: size * 1.12, color: on ? tones.band : paint.ink }} numberOfLines={1} allowFontScaling={false}>
            {name}
          </Text>
          {tick ? <View style={styles.right}>{picture(height * 0.4, height * 0.4, [0, 0, 24, 24], P("M4 13L10 19L21 6", null, tones.band, 5))}</View> : null}
          {count > 0 ? (
            <Animated.View key={count} entering={calm ? undefined : FadeInUp.duration(140)} style={styles.right}>
              <Text style={{ fontFamily: FONT.numeral, fontSize: figures, lineHeight: figures * 1.12, color: paint.ink }} allowFontScaling={false}>
                {count}
              </Text>
              {picture(icon + 4, icon * 1.2 + 4, [-(icon + 4) / 2, -(icon * 1.2 + 4) / 2, icon + 4, icon * 1.2 + 4], dry ? chit(icon) : tumbler(icon))}
            </Animated.View>
          ) : null}
        </View>
      )}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  board: { flex: 1, borderWidth: EDGE, borderRadius: 8, overflow: "hidden", flexDirection: "row", alignItems: "center", gap: 8 },
  centred: { justifyContent: "center", borderRadius: 12 },
  shade: { position: "absolute", left: 0, right: 0, bottom: 0, height: 7 },
  right: { marginLeft: "auto", flexDirection: "row", alignItems: "center", gap: 6 },
});
