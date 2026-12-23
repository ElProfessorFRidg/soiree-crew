import { memo, useEffect, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { scaled } from "@crew/design-tokens";
import { haptic } from "@/motion/haptics";
import { easings } from "@/motion/easing";
import { useGameT, type GameMessageKey } from "../../i18n";
import { paint } from "../colours";
import { DOCK_WIDTH } from "../frame";
import { slidesOut } from "../leave";
import type { Scene } from "../useScene";
import { Blot, UndoMark, WipeMark } from "./PencilArt";
import { LIP, toolWidth, type DrawLayout } from "./layout";

export const INKS: readonly { colour: string; name: GameMessageKey }[] = [
  { colour: paint.ink, name: "games.quickDraw.colourInk" },
  { colour: "#C2412E", name: "games.quickDraw.colourCoral" },
  { colour: "#2F6F8F", name: "games.quickDraw.colourWater" },
  { colour: "#3E7D4C", name: "games.quickDraw.colourMint" },
  { colour: "#B57A0F", name: "games.quickDraw.colourAmber" },
];
const RISE = 220;

interface PanelProps {
  scene: Scene;
  layout: Pick<DrawLayout, "panel" | "aside" | "padding">;
  colour: string;
  /** Taller than usual, over the sheet. */
  height?: number;
  children: ReactNode;
}

/** What the hands of whoever draws need: under the sheet, or beside it. It slides in, and out by the same edge. */
export function Panel({ scene, layout, colour, height, children }: PanelProps) {
  const { frame, calm } = scene;
  const { panel, aside, padding } = layout;
  const tall = height ?? panel.height;
  const away = aside ? panel.width : panel.height;
  const off = useSharedValue(calm ? 0 : away);
  useEffect(() => {
    if (!calm) off.value = withTiming(0, { duration: scaled(RISE), easing: easings.out });
  }, []);
  const comes = useAnimatedStyle(() => ({ transform: [aside ? { translateX: off.value } : { translateY: off.value }] }), [aside]);
  return (
    <Animated.View exiting={calm ? undefined : slidesOut(aside ? { x: away } : { y: away })} style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View style={[styles.panel, aside ? styles.aside : styles.under, { left: panel.x, top: frame.height - tall, width: panel.width, height: tall + 60, backgroundColor: colour, paddingTop: padding }, comes]}>
        <View style={styles.inner}>{children}</View>
      </Animated.View>
    </Animated.View>
  );
}

interface ToolProps {
  height: number;
  width: number;
  colour: string;
  ground: string;
  onColour: (colour: string) => void;
  onUndo: () => void;
  onWipe: () => void;
}

/** Five colours, the last stroke back, the whole sheet clean. */
export const Tools = memo(function Tools({ height, width, colour, ground, onColour, onUndo, onWipe }: ToolProps) {
  const g = useGameT();
  const each = toolWidth(width);
  const blot = Math.min(each - 6, height * 0.84);
  const mark = Math.min(34, height * 0.66);
  return (
    <Animated.View entering={FadeIn.duration(120)} style={[styles.tools, { height }]}>
      {INKS.map((ink) => (
        <Pressable
          key={ink.colour}
          accessibilityRole="radio"
          accessibilityState={{ checked: colour === ink.colour }}
          accessibilityLabel={g.t("games.quickDraw.colour", { name: g.t(ink.name) })}
          onPress={() => {
            haptic.select();
            onColour(ink.colour);
          }}
          style={[styles.tool, { width: each, height }]}
        >
          {({ pressed }) => (
            <View style={{ transform: [{ scale: pressed ? 0.88 : 1 }] }}>
              <Blot size={blot} colour={ink.colour} on={colour === ink.colour} />
            </View>
          )}
        </Pressable>
      ))}
      <Tool label={g.t("games.quickDraw.undo")} width={each} height={height} onPress={onUndo}>
        <UndoMark size={mark} />
      </Tool>
      <View style={styles.apart} />
      <Tool label={g.t("games.quickDraw.clear")} width={each} height={height} onPress={onWipe}>
        <WipeMark size={mark} ground={ground} />
      </Tool>
    </Animated.View>
  );
});

function Tool({ label, width, height, onPress, children }: { label: string; width: number; height: number; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        haptic.select();
        onPress();
      }}
      style={[styles.tool, { width, height }]}
    >
      {({ pressed }) => <View style={{ transform: [{ scale: pressed ? 0.84 : 1 }] }}>{children}</View>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: { position: "absolute", borderColor: paint.ink },
  under: { borderTopWidth: LIP },
  aside: { borderLeftWidth: LIP, borderTopWidth: LIP },
  inner: { width: "100%", maxWidth: DOCK_WIDTH, alignSelf: "center" },
  tools: { flexDirection: "row", alignItems: "center", justifyContent: "center", marginBottom: 8 },
  tool: { alignItems: "center", justifyContent: "center" },
  apart: { width: 14 },
});
