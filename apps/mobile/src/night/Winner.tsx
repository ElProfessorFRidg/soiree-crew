import { useEffect, useMemo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming, type SharedValue } from "react-native-reanimated";
import { duration, palette, radius } from "@crew/design-tokens";
import type { PersonTones } from "@/games/scene/colours";
import { easings } from "@/motion/easing";
import { haptic } from "@/motion/haptics";
import { Icon } from "@/ui/Icon";
import { Text } from "@/ui/Text";
import { INK } from "./colours";

const HEIGHT = 224;
const PIECES = 22;
const linear = Easing.linear;

interface Props {
  title: string;
  /** Under the title: the people of a team. */
  sub?: string;
  tones: PersonTones;
  /** Who won, under the crown. */
  children?: ReactNode;
  /** It has just happened on this screen: the crown drops. Coming back later finds it in place. */
  fresh: boolean;
}

/** The end of a night game: the crown drops on whoever won, on their colour. */
export function Winner({ title, sub, tones, children, fresh }: Props) {
  const reduced = useReducedMotion();
  const still = reduced || !fresh;
  const crown = useSharedValue(still ? 1 : 0);
  const fall = useSharedValue(still ? 1 : 0);
  useEffect(() => {
    if (fresh) haptic.heavy();
    if (still) return;
    crown.value = withTiming(1, { duration: duration.crownDrop, easing: easings.overshoot });
    fall.value = withDelay(duration.crownDrop / 2, withTiming(1, { duration: duration.confetti, easing: linear }));
    // Once per victory: the page is rebuilt with the next one.
  }, []);
  const dropped = useAnimatedStyle(() => ({ opacity: Math.min(1, crown.value * 1.6), transform: [{ translateY: (1 - crown.value) * -90 }, { rotate: `${(1 - crown.value) * -24}deg` }, { scale: 1 + (1 - crown.value) * 0.6 }] }));
  return (
    <View style={[styles.block, { backgroundColor: tones.wall }]} accessible accessibilityLabel={sub ? `${title}. ${sub}` : title} accessibilityLiveRegion="polite">
      <View style={[styles.floor, { backgroundColor: tones.floor }]} />
      {still ? null : <Confetti fall={fall} />}
      <Animated.View style={dropped}>
        <Icon name="crown" size={54} color={palette.accent.amber} />
      </Animated.View>
      {children}
      <View style={[styles.band, { backgroundColor: tones.band, borderBottomColor: tones.edge }]}>
        <Text variant="h1" color={INK} align="center" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.6}>
          {title}
        </Text>
        {sub ? (
          <Text variant="h3" color={INK} align="center">
            {sub}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function Confetti({ fall }: { fall: SharedValue<number> }) {
  const pieces = useMemo(
    () => Array.from({ length: PIECES }, (_, i) => ({ left: ((i * 37) % 100) + (i % 3), delay: ((i * 53) % 40) / 100, turns: 180 + ((i * 97) % 540), colour: palette.avatar[i % palette.avatar.length]!, wide: i % 2 === 0 })),
    [],
  );
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {pieces.map((piece, i) => (
        <Piece key={i} fall={fall} {...piece} />
      ))}
    </View>
  );
}

function Piece({ fall, left, delay, turns, colour, wide }: { fall: SharedValue<number>; left: number; delay: number; turns: number; colour: string; wide: boolean }) {
  const style = useAnimatedStyle(() => {
    const t = Math.max(0, Math.min(1, (fall.value - delay) / (1 - delay)));
    return { opacity: t === 0 || t === 1 ? 0 : 1, transform: [{ translateY: -20 + t * (HEIGHT + 40) }, { rotate: `${t * turns}deg` }] };
  });
  return <Animated.View style={[styles.piece, { left: `${left}%`, backgroundColor: colour, width: wide ? 12 : 7, height: wide ? 7 : 12 }, style]} />;
}

const styles = StyleSheet.create({
  block: { minHeight: HEIGHT, borderRadius: radius.sheet, overflow: "hidden", alignItems: "center", justifyContent: "flex-end", gap: 8, paddingTop: 18 },
  floor: { position: "absolute", left: 0, right: 0, bottom: 0, height: 96 },
  band: { alignSelf: "stretch", paddingHorizontal: 18, paddingVertical: 16, borderBottomWidth: 6 },
  piece: { position: "absolute", top: 0, borderRadius: 2 },
});
