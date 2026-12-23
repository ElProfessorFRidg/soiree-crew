import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { duration, radius } from "@crew/design-tokens";
import { easings } from "@/motion/easing";
import { haptic } from "@/motion/haptics";
import { Avatar } from "@/ui/Avatar";
import { Icon } from "@/ui/Icon";
import { Text } from "@/ui/Text";
import { INK, MISSIONS, PAPER } from "./colours";

const HEIGHT = 256;
/** The envelope goes down as the letter comes up: that much less room kept empty above it. */
const DIP = 44;
/** How much of the envelope stays in front of the letter once it is out. */
const POCKET = 116;
const LETTER = 206;

interface Props {
  target: { userId: string; name: string };
  mission: string;
  /** Said before the target's name. */
  targetLabel: string;
  hint: string;
  secretLabel: string;
  big: boolean;
  /** The page stops scrolling while a finger holds the envelope. */
  onHold: (held: boolean) => void;
}

/**
 * N-41: the mission stays in its envelope and comes out only under a finger. Nothing of it is on the
 * screen before, not even hidden: a screenshot or a neighbour's look finds a closed envelope.
 */
export function SecretEnvelope({ target, mission, targetLabel, hint, secretLabel, big, onHold }: Props) {
  const still = useReducedMotion();
  const [width, setWidth] = useState(0);
  const [open, setOpen] = useState(false);
  const out = useSharedValue(0);
  const touched = useRef(false);

  useEffect(() => {
    out.value = still ? (open ? 1 : 0) : withTiming(open ? 1 : 0, { duration: open ? duration.enter : duration.toggle, easing: easings.out });
  }, [open, still, out]);
  const show = (next: boolean) => {
    if (next === open) return;
    haptic.holdTick();
    setOpen(next);
    onHold(next);
  };

  // The flap turns over its top edge, then the letter rises behind the pocket.
  const flap = useAnimatedStyle(() => {
    const t = Math.min(1, out.value * 2);
    return { transform: [{ translateY: out.value * DIP - FLAP / 2 }, { scaleY: 1 - 2 * t }, { translateY: FLAP / 2 }] };
  });
  const dip = useAnimatedStyle(() => ({ transform: [{ translateY: out.value * DIP }] }));
  const flapBehind = useAnimatedStyle(() => ({ opacity: out.value > 0.25 ? 1 : 0 }));
  const flapFront = useAnimatedStyle(() => ({ opacity: out.value > 0.25 ? 0 : 1 }));
  const letter = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - Math.max(0, out.value * 1.4 - 0.4)) * (HEIGHT - POCKET - 26) }] }));
  const seal = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, out.value * 4), transform: [{ scale: 1 - out.value * 0.4 }] }));

  const w = width;
  const top = HEIGHT - BODY;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={open ? `${targetLabel}: ${target.name}. ${mission}` : hint}
      accessibilityState={{ expanded: open }}
      // The finger may slide while reading; only lifting it closes the envelope.
      pressRetentionOffset={400}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      onPressIn={() => {
        touched.current = true;
        show(true);
      }}
      onPressOut={() => show(false)}
      onPress={() => {
        // A screen reader activates without touching: it opens and closes the envelope instead of holding it.
        if (!touched.current) show(!open);
        touched.current = false;
      }}
      style={styles.stage}
    >
      {w ? (
        <>
          <Animated.View style={[styles.layer, { top, height: BODY, backgroundColor: MISSIONS.deep, borderRadius: radius.button }, dip]} />
          <Animated.View style={[styles.layer, { top, height: FLAP }, flapBehind, flap]}>
            <Flap width={w} fill={MISSIONS.wall} />
          </Animated.View>
          <Animated.View style={[styles.letter, letter]}>
            {open ? (
              <Animated.View entering={FadeIn.duration(duration.toggle)} style={styles.words}>
                <View style={styles.who}>
                  <Avatar personId={target.userId} name={target.name} size={big ? 52 : 44} />
                  <View style={styles.flex}>
                    <Text variant="small" color={MISSIONS.deep}>
                      {targetLabel}
                    </Text>
                    <Text variant="h2" color={INK} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
                      {target.name}
                    </Text>
                  </View>
                </View>
                <Text variant="h2" color={INK} style={big ? styles.big : undefined} numberOfLines={4} adjustsFontSizeToFit minimumFontScale={0.6}>
                  {mission}
                </Text>
              </Animated.View>
            ) : null}
          </Animated.View>
          <Animated.View style={[styles.layer, { top: HEIGHT - POCKET, height: POCKET }, dip]} pointerEvents="none">
            <Svg width={w} height={POCKET}>
              <Path d={`M0 0 L${w / 2} 42 L${w} 0 V${POCKET - 18} Q${w} ${POCKET} ${w - 18} ${POCKET} H18 Q0 ${POCKET} 0 ${POCKET - 18} Z`} fill={MISSIONS.band} />
              <Path d={`M0 0 L${w / 2} 42 L${w} 0`} stroke={MISSIONS.edge} strokeWidth={3} fill="none" />
            </Svg>
            <View style={styles.hint}>
              <Text variant="h3" align="center" color={INK} numberOfLines={2}>
                {hint}
              </Text>
            </View>
          </Animated.View>
          <Animated.View style={[styles.layer, { top, height: FLAP }, flapFront, flap]} pointerEvents="none">
            <Flap width={w} fill={MISSIONS.band} />
          </Animated.View>
          <Animated.View style={[styles.seal, { left: w / 2 - 36, top: top + FLAP - 54 }, seal]} pointerEvents="none">
            <Icon name="x:mask" size={34} color={INK} />
            <Text variant="tab" color={INK}>
              {secretLabel}
            </Text>
          </Animated.View>
        </>
      ) : null}
    </Pressable>
  );
}

const BODY = 208;
const FLAP = 128;

function Flap({ width, fill }: { width: number; fill: string }) {
  return (
    <Svg width={width} height={FLAP}>
      <Path d={`M14 0 H${width - 14} Q${width} 0 ${width - 6} 12 L${width / 2 + 16} ${FLAP - 10} Q${width / 2} ${FLAP} ${width / 2 - 16} ${FLAP - 10} L6 12 Q0 0 14 0 Z`} fill={fill} stroke={MISSIONS.edge} strokeWidth={2.5} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  stage: { height: HEIGHT, overflow: "hidden", borderRadius: radius.button },
  layer: { position: "absolute", left: 0, right: 0 },
  letter: { position: "absolute", left: 14, right: 14, top: 0, height: LETTER + 40, borderRadius: radius.button, backgroundColor: PAPER },
  words: { height: LETTER - 6, padding: 16, gap: 12 },
  who: { flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1, minWidth: 0 },
  big: { fontSize: 26, lineHeight: 31 },
  hint: { position: "absolute", left: 24, right: 24, bottom: 14, height: 44, justifyContent: "flex-end" },
  seal: { position: "absolute", width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center", backgroundColor: "#F4B33D" },
});
