import { memo, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { paint } from "./colours";
import { HEADER_HEIGHT } from "./frame";
import { FONT } from "./metrics";

const TARGET = 44;
/** Late in the night a near miss on the players must not log a drink. */
const CUP_APART = 12;

/** Centres of what the header holds, from its left edge: back, title, "?", players, cup. */
export function headerSpots(width: number, drunk: boolean): readonly number[] {
  const cup = width - 6 - 0.5 * TARGET;
  const players = cup - TARGET - (drunk ? CUP_APART : 0);
  return [26, 120, players - TARGET, players, cup];
}

/**
 * The same thing in cream and in ink, one over the other: each word takes the tone that reads on
 * what passes under it, on the frame it passes.
 */
function TwoTones({ ink, spot, children }: { ink: SharedValue<readonly number[]>; spot: number; children: (colour: string) => ReactNode }) {
  const cream = useAnimatedStyle(() => ({ opacity: 1 - (ink.value[spot] ?? 0) }));
  const dark = useAnimatedStyle(() => ({ opacity: ink.value[spot] ?? 0 }));
  return (
    <View>
      <Animated.View style={cream}>{children(paint.cream)}</Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, dark]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        {children(paint.ink)}
      </Animated.View>
    </View>
  );
}

const BACK = "M17 5l-9 8.5 9 8.5";
const USERS = "M9.6 3.5a4.7 4.7 0 110 9.4 4.7 4.7 0 010-9.4zM1 22.5c0-5.4 3.4-8.4 8.6-8.4s8.6 3 8.6 8.4zM16.4 3.9a4.5 4.5 0 010 8.6 7.4 7.4 0 000-8.6zM18.6 14.6c4 .5 6.4 3.3 6.4 7.9h-4.4c0-3.3-.6-5.9-2-7.9z";
/** A tumbler with a plus cut out of it: whatever is behind shows through. */
const CUP = "M4.5 3h17l-2.3 20.5H6.8zM11.6 9.3h2.8v2.8h2.8v2.8h-2.8v2.8h-2.8v-2.8H8.8v-2.8h2.8z";
const HOME = "M13 3.2L2.8 12.4h3v10.1H11v-6.4h4v6.4h5.2V12.4h3z";

function Glyph({ d, colour, stroked = false, size = 26 }: { d: string; colour: string; stroked?: boolean; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 26 26">
      <Path d={d} fill={stroked ? "none" : colour} fillRule="evenodd" stroke={stroked ? colour : "none"} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export interface SceneHeaderProps {
  top: number;
  title: string;
  status: string | null;
  ink: SharedValue<readonly number[]>;
  /** Live phases: "?" leaves without moving the others. */
  helpHidden: boolean;
  /** Nobody is at the table yet: there is no list to open. */
  alone?: boolean;
  /** Something else takes the place of the title for a while. */
  bare?: boolean;
  /** Adaptive levels 2 and 3. */
  drunk: boolean;
  onBack: () => void;
  onHelp: () => void;
  onPlayers: () => void;
  onDrink: () => void;
  /** Level 3: the way home takes the place of the title. */
  home: { label: string; onPress: () => void } | null;
  labels: { back: string; help: string; players: string; drink: string };
}

/** Header of a scene: 44 px straight on the drawing, no boxes. */
export const SceneHeader = memo(function SceneHeader({ top, title, status, ink, helpHidden, alone = false, bare = false, drunk, onBack, onHelp, onPlayers, onDrink, home, labels }: SceneHeaderProps) {
  const words = (first: string) => (
    <TwoTones ink={ink} spot={1}>
      {(colour) => (
        <>
          <Text style={[styles.title, { color: colour }]} numberOfLines={1} maxFontSizeMultiplier={1.15}>
            {first}
          </Text>
          {status ? (
            <Text style={[styles.status, { color: colour }]} numberOfLines={1} maxFontSizeMultiplier={1.15}>
              {status}
            </Text>
          ) : null}
        </>
      )}
    </TwoTones>
  );
  return (
    <View style={[styles.header, { top }]} pointerEvents="box-none">
      <Pressable accessibilityRole="button" accessibilityLabel={labels.back} onPress={onBack} style={styles.target}>
        <TwoTones ink={ink} spot={0}>{(colour) => <Glyph d={BACK} colour={colour} stroked />}</TwoTones>
      </Pressable>
      {home ? (
        <Pressable accessibilityRole="button" accessibilityLabel={home.label} onPress={home.onPress} disabled={bare} style={[styles.words, styles.home, bare && styles.gone]} accessibilityElementsHidden={bare} importantForAccessibility={bare ? "no-hide-descendants" : "auto"}>
          <TwoTones ink={ink} spot={1}>{(colour) => <Glyph d={HOME} colour={colour} size={24} />}</TwoTones>
          <View style={styles.beside}>{words(home.label)}</View>
        </Pressable>
      ) : (
        <View style={[styles.words, bare && styles.gone]} accessible accessibilityRole="header" accessibilityLabel={status ? `${title}, ${status}` : title}>
          {words(title)}
        </View>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={labels.help}
        onPress={onHelp}
        disabled={helpHidden}
        style={[styles.target, helpHidden && styles.gone]}
        accessibilityElementsHidden={helpHidden}
        importantForAccessibility={helpHidden ? "no-hide-descendants" : "auto"}
      >
        <TwoTones ink={ink} spot={2}>
          {(colour) => (
            <Text style={[styles.help, { color: colour }]} allowFontScaling={false}>
              ?
            </Text>
          )}
        </TwoTones>
      </Pressable>
      {alone ? null : (
        <Pressable accessibilityRole="button" accessibilityLabel={labels.players} onPress={onPlayers} style={styles.target}>
          <TwoTones ink={ink} spot={3}>{(colour) => <Glyph d={USERS} colour={colour} />}</TwoTones>
        </Pressable>
      )}
      <Pressable accessibilityRole="button" accessibilityLabel={labels.drink} onPress={onDrink} style={[styles.target, drunk && styles.apart]}>
        <TwoTones ink={ink} spot={4}>{(colour) => <Glyph d={CUP} colour={colour} />}</TwoTones>
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  header: { position: "absolute", left: 0, right: 0, height: HEADER_HEIGHT, flexDirection: "row", alignItems: "center", paddingLeft: 4, paddingRight: 6 },
  target: { width: TARGET, height: TARGET, alignItems: "center", justifyContent: "center" },
  words: { flex: 1, minWidth: 0, paddingLeft: 4 },
  home: { height: TARGET, flexDirection: "row", alignItems: "center", gap: 8 },
  beside: { flex: 1, minWidth: 0 },
  title: { fontFamily: FONT.bold, fontSize: 17, lineHeight: 21 },
  status: { fontFamily: FONT.body, fontSize: 15, lineHeight: 19 },
  help: { fontFamily: FONT.bold, fontSize: 27, lineHeight: 34 },
  apart: { marginLeft: CUP_APART },
  gone: { opacity: 0 },
});
