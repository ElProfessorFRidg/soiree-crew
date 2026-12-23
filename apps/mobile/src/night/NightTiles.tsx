import { router } from "expo-router";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { duration, radius } from "@crew/design-tokens";
import type { PersonTones } from "@/games/scene/colours";
import { useT } from "@/i18n";
import { formatClock } from "@/i18n/format";
import { easings } from "@/motion/easing";
import type { NightSummary } from "@/server/crewData";
import { useNow } from "@/state/hooks";
import { useAppStore } from "@/state/store";
import { useTheme } from "@/theme";
import { Icon, type AnyIconName } from "@/ui/Icon";
import { ScalePressable } from "@/ui/Pressable";
import { Text } from "@/ui/Text";
import { BETS, INK, MISSIONS, PLAN } from "./colours";
import { nextStop } from "./stops";

interface Tile {
  key: string;
  label: string;
  /** What is going on, or what a tap starts. */
  line: string;
  icon: AnyIconName;
  tones: PersonTones;
  /** Waits for me: the tile beats. */
  calling: boolean;
  go: () => void;
}

/**
 * N-41 to N-43: what the crew does together tonight, one tile each. A tile says where things stand, so
 * nobody opens a page to find nothing there. Nothing at all on a server that does not have them.
 */
export function NightTiles({ partyId, night, over = false }: { partyId: string; night: NightSummary | undefined; over?: boolean }) {
  const i18n = useT();
  const hourCycle = useAppStore((state) => state.preferences.hourCycle);
  const now = useNow(30_000);
  if (!night) return null;
  const { missions, bets, stops } = night;
  const next = nextStop(stops, now);
  const tiles: Tile[] = [
    {
      key: "missions",
      label: i18n.t("night.missions.short"),
      line: !missions ? i18n.t("night.missions.launch") : missions.claimed ? i18n.t("night.missions.toConfirm") : missions.status === "lobby" ? i18n.t("night.missions.recruiting") : i18n.plural("night.missions.alive", missions.alive),
      icon: "x:mask",
      tones: MISSIONS,
      calling: !!missions && (missions.claimed || (missions.status === "lobby" && !missions.mine)),
      go: () => router.push({ pathname: "/missions", params: { partyId } }),
    },
    {
      key: "bets",
      label: i18n.t("night.bets.short"),
      line: bets.waiting ? i18n.plural("night.bets.waiting", bets.waiting) : bets.open ? i18n.plural("night.bets.running", bets.open) : i18n.t("night.bets.start"),
      icon: "x:target",
      tones: BETS,
      calling: bets.waiting > 0,
      go: () => router.push({ pathname: "/bets", params: { partyId } }),
    },
    {
      key: "plan",
      label: i18n.t("night.plan.title"),
      line: next ? `${formatClock(next.at, i18n.language, hourCycle)} ${next.name}` : i18n.t("night.plan.start"),
      icon: "x:map",
      tones: PLAN,
      calling: false,
      go: () => router.push({ pathname: "/plan", params: { partyId } }),
    },
  ];
  // The party is over: what is left is the bets nobody has settled.
  const left = over ? tiles.filter((tile) => tile.key === "bets" && bets.open > 0) : tiles;
  if (!left.length) return null;
  return (
    <View style={styles.row}>
      {left.map((tile) => (
        <NightTile key={tile.key} tile={tile} />
      ))}
    </View>
  );
}

function NightTile({ tile }: { tile: Tile }) {
  const theme = useTheme();
  const still = useReducedMotion();
  const beat = useSharedValue(0);
  useEffect(() => {
    if (!tile.calling || still) {
      cancelAnimation(beat);
      beat.value = 0;
      return;
    }
    // Two seconds of rest between beats: it catches the eye without keeping it.
    beat.value = withRepeat(withSequence(withTiming(1, { duration: duration.pop, easing: easings.out }), withTiming(0, { duration: duration.pop, easing: easings.out }), withTiming(0, { duration: duration.pulse })), -1);
    return () => cancelAnimation(beat);
  }, [tile.calling, still, beat]);
  const badge = useAnimatedStyle(() => ({ transform: [{ scale: 1 + beat.value * 0.14 }, { rotate: `${beat.value * -8}deg` }] }));
  return (
    <ScalePressable accessibilityRole="button" accessibilityLabel={`${tile.label}, ${tile.line}`} onPress={tile.go} style={[styles.tile, { backgroundColor: tile.tones.band }]}>
      <Animated.View style={[styles.badge, { backgroundColor: tile.tones.wall }, badge]}>
        <Icon name={tile.icon} size={20} color={tile.tones.band} />
      </Animated.View>
      <View>
        <Text variant="h3" color={INK} style={styles.label} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
          {tile.label}
        </Text>
        <Text variant="tag" color={INK} numberOfLines={2}>
          {tile.line}
        </Text>
      </View>
      {tile.calling ? <View style={[styles.dot, { backgroundColor: theme.danger, borderColor: tile.tones.band }]} /> : null}
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 8 },
  tile: { flex: 1, minWidth: 0, minHeight: 104, borderRadius: radius.button, paddingVertical: 12, paddingHorizontal: 8, justifyContent: "space-between", gap: 10 },
  badge: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  // Three tiles on a small phone: the longest of these words, in any language, still fits whole.
  label: { fontSize: 15, lineHeight: 20 },
  dot: { position: "absolute", top: 10, right: 10, width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
});
