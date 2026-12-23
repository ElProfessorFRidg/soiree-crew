import { useMemo } from "react";
import { useWindowDimensions } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { haptic } from "@/motion/haptics";
import { useEco } from "@/power/eco";
import { sceneFrame, type SceneFrame } from "./frame";
import { useSceneLock, type SceneLock } from "./useSceneLock";

/** The tap that ended one step is not the first one of the next. */
export const SAME_TAP = 700;

export interface Scene {
  frame: SceneFrame;
  /** Adaptive levels 2 and 3. */
  drunk: boolean;
  /** Reduce Motion on this phone. */
  reduce: boolean;
  /** One cut or a short fade instead of a movement. */
  calm: boolean;
  /** Nothing that moves by itself either. */
  still: boolean;
  lock: SceneLock;
  /** What a finger does: nothing while the scene is locked, then locks it for `ms`. */
  act: (move: () => void, ms?: number) => () => void;
}

export function useScene(drunk: boolean): Scene {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduce = useReducedMotion();
  const eco = useEco((s) => s.eco);
  const lock = useSceneLock(400);
  const frame = useMemo(() => sceneFrame({ width, height, top: insets.top, bottom: insets.bottom, drunk }), [width, height, insets.top, insets.bottom, drunk]);
  const calm = drunk || reduce;
  return {
    frame,
    drunk,
    reduce,
    calm,
    still: calm || eco,
    lock,
    act: (move, ms = SAME_TAP) => () => {
      if (lock.isLocked()) return;
      lock.lock(ms);
      haptic.select();
      move();
    },
  };
}
