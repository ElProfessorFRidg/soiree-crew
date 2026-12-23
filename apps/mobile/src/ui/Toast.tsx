import { useEffect } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut, SlideInDown } from "react-native-reanimated";
import { create } from "zustand";
import { duration, radius, scaled } from "@crew/design-tokens";
import { easings } from "@/motion/easing";
import { useTheme } from "@/theme";
import { Button } from "./Button";
import { Text } from "./Text";

export interface ToastSpec {
  message: string;
  /** Compatibility notices have one root host, including screens without local action toasts. */
  channel?: "compatibility";
  tone?: "info" | "danger";
  action?: { label: string; onPress: () => void };
  /** Undo toasts stay 5 s (ADP-04); errors stay until dismissed or replaced by the next one. */
  durationMs?: number;
}

interface QueuedToast extends ToastSpec {
  id: number;
}

interface ToastState {
  queue: QueuedToast[];
}

const useToastStore = create<ToastState>(() => ({ queue: [] }));
let nextId = 1;

/** One queue for the whole app (SYNC-07): toasts wait their turn instead of stacking. */
export function showToast(spec: ToastSpec): number {
  const id = nextId++;
  useToastStore.setState((state) => ({ queue: [...state.queue, { ...spec, id }] }));
  AccessibilityInfo.announceForAccessibility(spec.message);
  return id;
}

export function dismissToast(id: number): void {
  useToastStore.setState((state) => ({ queue: state.queue.filter((toast) => toast.id !== id) }));
}

export function useToastVisible(channel: ToastSpec["channel"]): boolean {
  return useToastStore((state) => state.queue.some((toast) => toast.channel === channel));
}

export function ToastHost({ bottomOffset, over, large, channel }: { bottomOffset: number; /** Near the top instead, where the bottom of the screen belongs to a game. */ over?: { top: number; left: number; right: number }; large?: boolean; channel?: "compatibility" }) {
  const theme = useTheme();
  const current = useToastStore((state) => state.queue.find((toast) => toast.channel === channel));

  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => dismissToast(current.id), current.durationMs ?? 5_000);
    return () => clearTimeout(timer);
  }, [current]);

  if (!current) return null;
  const danger = current.tone === "danger";
  return (
    <Animated.View
      key={current.id}
      entering={over ? FadeIn.duration(duration.toggle) : SlideInDown.duration(duration.toastIn).easing(easings.out)}
      exiting={FadeOut.duration(scaled(160))}
      accessibilityLiveRegion="polite"
      style={[
        styles.toast,
        { backgroundColor: danger ? theme.danger : theme.text },
        over ? [!large && styles.over, over] : { bottom: bottomOffset },
        large && styles.large,
        // Under a header, the undo stays away from the button on the right that sent the message.
        large && over && styles.mirrored,
      ]}
    >
      <View style={styles.message}>
        <Text variant="h3" color={danger ? theme.onAccent : theme.bg} style={large ? { fontSize: 19, lineHeight: 24 } : over ? { fontSize: 14, lineHeight: 17 } : { fontSize: 14 }}>
          {current.message}
        </Text>
      </View>
      {current.action ? (
        <Button
          label={current.action.label}
          variant="secondary"
          height={large ? 64 : 40}
          style={{ backgroundColor: theme.bg }}
          onPress={() => {
            current.action?.onPress();
            dismissToast(current.id);
          }}
        />
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: "absolute",
    left: 14,
    right: 14,
    borderRadius: radius.toast,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    zIndex: 10,
  },
  large: {
    paddingVertical: 18,
  },
  over: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  mirrored: {
    flexDirection: "row-reverse",
  },
  message: {
    flex: 1,
  },
});
