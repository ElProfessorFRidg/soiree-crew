import { memo, useMemo, type ReactNode } from "react";
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { bake, poseAt, type Key } from "./keys";

interface PartProps {
  clock: SharedValue<number>;
  /** Kept between renders by whoever gives them: they are baked once. */
  keys: readonly Key[];
  style?: StyleProp<ViewStyle>;
  /** Something in it can be touched. */
  live?: boolean;
  children: ReactNode;
}

/** One layer of a drawing, moved as a whole by its clock. Its picture is painted once. */
export const Part = memo(function Part({ clock, keys, style, live = false, children }: PartProps) {
  const track = useMemo(() => bake(keys), [keys]);
  const moved = useAnimatedStyle(() => {
    const p = poseAt(track, clock.value);
    return { opacity: p.o, transform: [{ translateX: p.x }, { translateY: p.y }, { rotate: `${p.r}deg` }, { scaleX: p.sx }, { scaleY: p.sy }] };
  }, [track]);
  return (
    <Animated.View pointerEvents={live ? "box-none" : "none"} style={[styles.part, style, moved]}>
      {children}
    </Animated.View>
  );
});

const styles = StyleSheet.create({ part: { position: "absolute" } });
