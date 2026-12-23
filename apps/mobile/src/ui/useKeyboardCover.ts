import { useEffect, useState } from "react";
import { Keyboard, Platform, useWindowDimensions, type KeyboardEvent } from "react-native";

/**
 * How much of the bottom of the window the keyboard covers, for a screen that places everything itself.
 * Measured from the top of the keyboard, so it is right whether or not Android shrinks the window for it.
 * iOS says it before the keyboard moves; Android only after.
 */
export function useKeyboardCover(): number {
  const { width, height } = useWindowDimensions();
  const [top, setTop] = useState<number | null>(null);
  useEffect(() => {
    if (Platform.OS === "web") {
      const view = typeof window === "undefined" ? null : window.visualViewport;
      if (!view) return;
      // A bar of the browser that comes and goes is not a keyboard.
      const read = () => setTop(window.innerHeight - view.height > 120 ? view.height + view.offsetTop : null);
      view.addEventListener("resize", read);
      return () => view.removeEventListener("resize", read);
    }
    // A keyboard that floats over an iPad covers no edge.
    const read = ({ endCoordinates: end }: KeyboardEvent) => setTop(end.width > 0 && end.width < width * 0.9 ? null : end.screenY);
    const subscriptions = Platform.OS === "ios" ? [Keyboard.addListener("keyboardWillChangeFrame", read)] : [Keyboard.addListener("keyboardDidShow", read), Keyboard.addListener("keyboardDidHide", () => setTop(null))];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, [width]);
  return top === null ? 0 : Math.max(0, Math.round(height - top));
}
