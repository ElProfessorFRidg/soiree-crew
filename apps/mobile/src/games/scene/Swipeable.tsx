import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { scaled, spring } from "@crew/design-tokens";
import { easings } from "@/motion/easing";
import { swipeDecision, type SwipeSide } from "@/motion/math/swipe";
import { LEAVE } from "./leave";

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
  /** How it leaves when a button sent it away, in calm mode too. */
  exiting?: React.ComponentProps<typeof Animated.View>["exiting"];
  children: ReactNode;
}

const FLY = 170;

/** MOT-06 on a drawing: the card follows the finger and leaves on that side, the next one is already behind it. */
export function Swipeable({ cardKey, order, width, height, enabled, calm, stays = false, onSwipe, exiting, children }: Props) {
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
  return (
    <GestureDetector gesture={pan}>
      <Animated.View collapsable={false} style={[styles.card, { width, height }, moved]}>
        <Animated.View key={cardKey} exiting={thrown === cardKey ? undefined : (exiting ?? (calm ? undefined : LEAVE.right))} style={[styles.card, { zIndex: order }]}>
          {children}
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({ card: { position: "absolute", left: 0, top: 0 } });
