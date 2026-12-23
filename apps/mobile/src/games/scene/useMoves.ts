import { useLayoutEffect, useRef } from "react";
import { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { scaled } from "@crew/design-tokens";
import { easings } from "@/motion/easing";

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** As long as a keyboard takes to come up. */
const MS = 240;

/** For something that is given another place, or another size: it goes there from where it was, instead of being there at once. */
export function useMoves(box: Box, calm: boolean) {
  const last = useRef(box);
  const from = useSharedValue({ x: 0, y: 0, s: 1 });
  const far = useSharedValue(0);
  useLayoutEffect(() => {
    const was = last.current;
    last.current = box;
    if (calm || (was.x === box.x && was.y === box.y && was.width === box.width && was.height === box.height)) return;
    from.value = { x: was.x + was.width / 2 - box.x - box.width / 2, y: was.y + was.height / 2 - box.y - box.height / 2, s: was.height / Math.max(1, box.height) };
    far.value = 1;
    far.value = withTiming(0, { duration: scaled(MS), easing: easings.out });
  }, [box.x, box.y, box.width, box.height]);
  return useAnimatedStyle(() => {
    const { x, y, s } = from.value;
    return { transform: [{ translateX: x * far.value }, { translateY: y * far.value }, { scale: 1 + (s - 1) * far.value }] };
  });
}
