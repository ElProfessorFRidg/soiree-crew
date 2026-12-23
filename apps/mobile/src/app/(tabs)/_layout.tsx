import { Redirect, Tabs } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import { useEffect, useState } from "react";
import { Platform, StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import { duration } from "@crew/design-tokens";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { BottomTabBarProps } from "expo-router/tabs";
import { useGameT } from "@/games/i18n";
import { useT } from "@/i18n";
import { easings } from "@/motion/easing";
import { haptic } from "@/motion/haptics";
import { useMorningAfter } from "@/recap/morning";
import { useHomeScreenActions } from "@/system/quickActions";
import { useLevelNow } from "@/state/levelNow";
import { useInvitations } from "@/server/socialData";
import { useSession } from "@/server/session";
import { isOnboarded, useAppStore } from "@/state/store";
import { useTheme } from "@/theme";
import { Icon, type AnyIconName } from "@/ui/Icon";
import { ScalePressable } from "@/ui/Pressable";
import { Text } from "@/ui/Text";
import { ToastHost } from "@/ui/Toast";
import { SidebarWidthContext } from "@/ui/layout";
import { navigationWidth } from "@/ui/pure/layout";

// Tabs appear as their features ship: no tab leads to an empty screen.
const TAB_ICONS: Record<string, AnyIconName> = {
  index: "glass",
  crew: "users",
  bars: "pin",
  games: "dice",
  me: "user",
};

/** One tab: the icon pops when it becomes the active one (DESIGN.md §5 pop), static under Reduce Motion. */
/** The "no account yet" dot: a pink that nothing else in the interface uses, so it reads at a glance (amber is the accent, red the counts). */
const NO_ACCOUNT_DOT = "#FF4FA3";

function TabItem({ label, icon, focused, onPress, badge = 0, dot = false }: { label: string; icon: AnyIconName; focused: boolean; onPress: () => void; badge?: number; dot?: boolean }) {
  const theme = useTheme();
  const i18n = useT();
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(1);
  useEffect(() => {
    if (!focused || reduceMotion) return;
    scale.value = withSequence(
      withTiming(1.14, { duration: duration.pop * 0.45, easing: easings.out }),
      withTiming(1, { duration: duration.pop * 0.55, easing: easings.out }),
    );
  }, [focused, reduceMotion, scale]);
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const color = focused ? theme.amberText : theme.tabInactive;
  return (
    <ScalePressable
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      // O-36: the badge is read out with the tab, not as a separate element.
      accessibilityLabel={badge > 0 ? `${label}, ${i18n.plural("crew.tabBadge", badge)}` : dot ? `${label}, ${i18n.t("account.guestCreate")}` : label}
      pressedScale={0.94}
      onPress={onPress}
      style={styles.item}
    >
      <Animated.View style={iconStyle}>
        <Icon name={icon} size={22} color={color} />
        {badge > 0 ? (
          <View style={[styles.badge, { backgroundColor: theme.danger, borderColor: theme.bg }]}>
            <Text variant="tag" color={theme.bg} style={styles.badgeText}>
              {badge > 99 ? "99+" : String(badge)}
            </Text>
          </View>
        ) : dot ? (
          <View style={[styles.dot, { backgroundColor: NO_ACCOUNT_DOT, borderColor: theme.bg }]} />
        ) : null}
      </Animated.View>
      {/* O-11: a long label wraps under the icon instead of being cut. */}
      <Text variant="tab" color={color} align="center">
        {label}
      </Text>
    </ScalePressable>
  );
}

function TabBar({ state, descriptors, navigateToTab }: BottomTabBarProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  // O-36: the real number of invitations waiting, on the Crew tab (DESIGN.md: badge in danger colour).
  const invitations = useInvitations((s) => s.total + (s.crewOffers?.length ?? 0));
  // Without an account the Moi tab carries a dot: that is where one is made.
  const signedIn = useSession((s) => s.session !== null);
  const slot = width / Math.max(1, state.routes.length);
  // A short amber line slides to the active tab.
  const x = useSharedValue(0);
  useEffect(() => {
    const target = state.index * slot;
    x.value = reduceMotion || slot === 0 ? target : withTiming(target, { duration: duration.toggle, easing: easings.toggle });
  }, [state.index, slot, reduceMotion, x]);
  const indicator = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View
      accessibilityRole="tablist"
      onLayout={(event) => setWidth(event.nativeEvent.layout.width - 12)}
      style={[styles.bar, { backgroundColor: theme.bg, borderTopColor: theme.line, paddingBottom: Math.max(insets.bottom, 10) }]}
    >
      {slot > 0 ? (
        <Animated.View pointerEvents="none" style={[styles.indicatorSlot, { width: slot }, indicator]}>
          <View style={[styles.indicator, { backgroundColor: theme.amber }]} />
        </Animated.View>
      ) : null}
      {state.routes.map((route, index) => (
        <TabItem
          key={route.key}
          label={descriptors[route.key]?.options.title ?? route.name}
          icon={TAB_ICONS[route.name] ?? "more"}
          focused={state.index === index}
          badge={route.name === "crew" ? invitations : 0}
          dot={route.name === "me" && !signedIn}
          onPress={() => {
            if (state.index === index) return;
            haptic.select();
            navigateToTab(route.key);
          }}
        />
      ))}
    </View>
  );
}

function Sidebar({ state, descriptors, navigateToTab, width }: BottomTabBarProps & { width: number }) {
  const theme = useTheme();
  const i18n = useT();
  const insets = useSafeAreaInsets();
  const invitations = useInvitations((s) => s.total + (s.crewOffers?.length ?? 0));
  const signedIn = useSession((s) => s.session !== null);
  const expanded = width > 100;
  return (
    <View accessibilityRole="tablist" accessibilityLabel={i18n.t("tabs.navigation")} style={[styles.sidebar, { width, paddingTop: insets.top + 24, paddingLeft: Math.max(12, insets.left), backgroundColor: theme.surface, borderRightColor: theme.line }]}>
      {expanded ? <Text variant="h3" style={{ marginBottom: 20 }}>{i18n.t("common.appName")}</Text> : null}
      {state.routes.map((route, index) => {
        const selected = state.index === index;
        const label = descriptors[route.key]?.options.title ?? route.name;
        const badge = route.name === "crew" ? invitations : 0;
        const dot = route.name === "me" && !signedIn;
        const color = selected ? theme.amberText : theme.textMuted;
        return (
          <ScalePressable key={route.key} accessibilityRole="tab" accessibilityState={{ selected }} accessibilityLabel={badge ? `${label}, ${i18n.plural("crew.tabBadge", badge)}` : dot ? `${label}, ${i18n.t("account.guestCreate")}` : label}
            onPress={() => { if (!selected) { haptic.select(); navigateToTab(route.key); } }}
            style={[styles.sideItem, { flexDirection: expanded ? "row" : "column", backgroundColor: selected ? theme.surfaceRaised : "transparent" }]}>
            <View><Icon name={TAB_ICONS[route.name] ?? "more"} color={color} size={24} />{dot || badge ? <View style={[styles.sideDot, { backgroundColor: badge ? theme.danger : NO_ACCOUNT_DOT }]} /> : null}</View>
            <Text variant={expanded ? "label" : "tab"} color={color} style={expanded ? { flex: 1 } : undefined} align={expanded ? "left" : "center"}>{label}</Text>
            {expanded && badge > 0 ? <Text variant="tag" color={theme.dangerText}>{badge > 99 ? "99+" : badge}</Text> : null}
          </ScalePressable>
        );
      })}
    </View>
  );
}

/**
 * iOS: the system tab bar (Liquid Glass from iOS 26, shrinks while scrolling), SF Symbols that fill
 * when selected, the system badge and selection haptic. Same tabs, titles and amber as Android's.
 */
function IosTabs({ toastOffset, largeToasts }: { toastOffset: number; largeToasts: boolean }) {
  const i18n = useT();
  const games = useGameT();
  const theme = useTheme();
  const invitations = useInvitations((s) => s.total + (s.crewOffers?.length ?? 0));
  const signedIn = useSession((s) => s.session !== null);
  return (
    <View style={{ flex: 1 }}>
      <NativeTabs
        tintColor={theme.amberText}
        iconColor={{ default: theme.tabInactive, selected: theme.amberText }}
        labelStyle={{ default: { color: theme.tabInactive }, selected: { color: theme.amberText } }}
        badgeBackgroundColor={theme.danger}
        minimizeBehavior="onScrollDown"
        screenListeners={{ tabPress: () => haptic.select() }}
      >
        <NativeTabs.Trigger name="index" contentStyle={{ backgroundColor: theme.bg }}>
          <NativeTabs.Trigger.Label>{i18n.t("tabs.party")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: "mug", selected: "mug.fill" }} />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="crew" contentStyle={{ backgroundColor: theme.bg }}>
          <NativeTabs.Trigger.Label>{i18n.t("crew.tab")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: "person.2", selected: "person.2.fill" }} />
          {invitations > 0 ? <NativeTabs.Trigger.Badge>{invitations > 99 ? "99+" : String(invitations)}</NativeTabs.Trigger.Badge> : null}
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="games" contentStyle={{ backgroundColor: theme.bg }}>
          <NativeTabs.Trigger.Label>{games.t("catalogue.title")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: "dice", selected: "dice.fill" }} />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="bars" contentStyle={{ backgroundColor: theme.bg }}>
          <NativeTabs.Trigger.Label>{i18n.t("bars.tab")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: "mappin.and.ellipse", selected: "mappin.circle.fill" }} />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="me" contentStyle={{ backgroundColor: theme.bg }}>
          <NativeTabs.Trigger.Label>{i18n.t("tabs.me")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: "person.crop.circle", selected: "person.crop.circle.fill" }} />
          {/* The system badge has one colour for every tab (red), so here it is a "!" rather than a dot. */}
          {signedIn ? null : <NativeTabs.Trigger.Badge>!</NativeTabs.Trigger.Badge>}
        </NativeTabs.Trigger>
      </NativeTabs>
      <ToastHost bottomOffset={toastOffset} large={largeToasts} />
    </View>
  );
}

export default function TabsLayout() {
  const { width } = useWindowDimensions();
  const tablet = Platform.OS !== "ios" || Platform.isPad;
  const sideWidth = tablet ? navigationWidth(width) : 0;
  const i18n = useT();
  const games = useGameT();
  const insets = useSafeAreaInsets();
  const onboarded = useAppStore(isOnboarded);
  useMorningAfter();
  useHomeScreenActions(i18n);
  // ADP-09: at levels 2 and 3 the undo button grows like everything else.
  const level = useLevelNow((state) => state.level);
  if (!onboarded) return <Redirect href="/onboarding" />;
  if (Platform.OS === "ios" && !tablet) return <IosTabs toastOffset={insets.bottom + 64} largeToasts={level >= 2} />;
  return (
    <SidebarWidthContext.Provider value={sideWidth}>
    <View style={{ flex: 1 }}>
      <Tabs screenOptions={{ headerShown: false, tabBarPosition: sideWidth ? "left" : "bottom" }} tabBar={(props) => sideWidth ? <Sidebar {...props} width={sideWidth} /> : <TabBar {...props} />}>
        <Tabs.Screen name="index" options={{ title: i18n.t("tabs.party") }} />
        <Tabs.Screen name="crew" options={{ title: i18n.t("crew.tab") }} />
        <Tabs.Screen name="games" options={{ title: games.t("catalogue.title") }} />
        <Tabs.Screen name="bars" options={{ title: i18n.t("bars.tab") }} />
        <Tabs.Screen name="me" options={{ title: i18n.t("tabs.me") }} />
      </Tabs>
      <ToastHost bottomOffset={insets.bottom + (sideWidth ? 24 : 76)} large={level >= 2} />
    </View>
    </SidebarWidthContext.Provider>
  );
}

const styles = StyleSheet.create({
  sidebar: { height: "100%", paddingRight: 12, borderRightWidth: 1, gap: 12 },
  sideItem: { minHeight: 64, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 12, alignItems: "center", gap: 10 },
  sideDot: { position: "absolute", right: -5, top: -4, width: 9, height: 9, borderRadius: 5 },
  bar: {
    flexDirection: "row",
    paddingTop: 10,
    paddingHorizontal: 6,
    borderTopWidth: 1,
  },
  indicatorSlot: { position: "absolute", top: -1, left: 6, alignItems: "center" },
  indicator: { width: 28, height: 2, borderRadius: 1 },
  badge: {
    position: "absolute",
    top: -6,
    left: 14,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { fontSize: 10, lineHeight: 12 },
  dot: { position: "absolute", top: -3, left: 15, width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
  item: {
    flex: 1,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
});
