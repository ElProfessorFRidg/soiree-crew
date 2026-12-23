import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, Text } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from "react-native-reanimated";
import { scaled, spring } from "@crew/design-tokens";
import { easings } from "@/motion/easing";
import { swipeDecision, swipeLabelOpacity, type SwipeSide } from "@/motion/math/swipe";
import { paint } from "./colours";
import { LEAVE } from "./leave";
import { FONT, fitSize } from "./metrics";

interface Props {
  /** Another card on the same spot. */
  cardKey: string | number;
  /** Goes down from one card to the next: the one that leaves passes over the one that was behind it. */
  order: number;
  width: number;
  height: number;
  /** Nothing asks for a precise gesture in drunk mode: the button does the same. */
  enabled: boolean;
  calm: boolean;
  /** What a swipe does here does not take the card away: it comes back. */
  stays?: boolean;
  onSwipe: (side: SwipeSide) => void;
  /** How it leaves when a button sent it away, in calm mode too. Null: whoever draws it does that. */
  exiting?: React.ComponentProps<typeof Animated.View>["exiting"] | null;
  /** What each side does, written on the card while it is held. */
  says?: { left: string; right: string };
  children: ReactNode;
}

const FLY = 170;

/** MOT-06 on a drawing: the card follows the finger and leaves on that side, the next one is already behind it. */
export function Swipeable({ cardKey, order, width, height, enabled, calm, stays = false, onSwipe, exiting, says, children }: Props) {
  const x = useSharedValue(0);
  const busy = useSharedValue(false);
  // A card thrown by the finger is already gone: it must not leave a second time.
  const [thrown, setThrown] = useState<string | number | null>(null);
  const swipe = useRef(onSwipe);
  swipe.current = onSwipe;
  const { snap } = spring;
  const fly = scaled(FLY);
  useLayoutEffect(() => {
    x.value = 0;
    busy.value = false;
  }, [cardKey]);
  const commit = (side: SwipeSide) => swipe.current(side);
  const pan = usePanGesture({
    enabled,
    activeOffsetX: [-12, 12],
    failOffsetY: [-18, 18],
    onActivate: () => {
      "worklet";
      if (!stays) runOnJS(setThrown)(cardKey);
    },
    onUpdate: (event) => {
      "worklet";
      if (!busy.value) x.value = stays ? event.translationX * 0.4 : event.translationX;
    },
    onDeactivate: (event) => {
      "worklet";
      if (busy.value) return;
      const side = swipeDecision(event.translationX, event.velocityX, width);
      if (side && !stays) {
        busy.value = true;
        x.value = withTiming((side === "left" ? -1 : 1) * (width + 90), { duration: fly, easing: easings.out }, (finished) => {
          "worklet";
          if (finished) runOnJS(commit)(side);
        });
        return;
      }
      x.value = withSpring(0, snap);
      if (side) runOnJS(commit)(side);
      else runOnJS(setThrown)(null);
    },
  });
  const moved = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { rotate: `${x.value * 0.025}deg` }] }));
  const leaves = exiting === undefined ? (calm ? undefined : LEAVE.right) : (exiting ?? undefined);
  return (
    <GestureDetector gesture={pan}>
      <Animated.View collapsable={false} style={[styles.card, { width, height }, moved]}>
        <Animated.View key={cardKey} exiting={thrown === cardKey ? undefined : leaves} style={[styles.card, { width, height, zIndex: order }]}>
          {children}
          {says ? (["left", "right"] as const).map((side) => <Says key={side} side={side} text={says[side]} x={x} width={width} />) : null}
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

/** Stamped on the edge that comes last, so that it is read under the finger. */
function Says({ side, text, x, width }: { side: SwipeSide; text: string; x: SharedValue<number>; width: number }) {
  const shows = useAnimatedStyle(() => ({ opacity: (side === "left" ? x.value < 0 : x.value > 0) ? swipeLabelOpacity(x.value, width) : 0 }), [side, width]);
  const size = fitSize(text, "numeral", 38, width * 0.7);
  return (
    <Animated.View pointerEvents="none" style={[styles.says, { bottom: 20, backgroundColor: side === "left" ? paint.red : "#1F6B43" }, side === "left" ? { right: 18, transform: [{ rotate: "7deg" }] } : { left: 18, transform: [{ rotate: "-7deg" }] }, shows]}>
      <Text style={{ fontFamily: FONT.numeral, fontSize: size, lineHeight: size * 1.15, color: paint.cream }} numberOfLines={1} allowFontScaling={false}>
        {text}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({ card: { position: "absolute", left: 0, top: 0 }, says: { position: "absolute", paddingHorizontal: 14, borderWidth: 4, borderColor: paint.ink, borderRadius: 8 } });
