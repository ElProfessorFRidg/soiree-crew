import { router } from "expo-router";
import { Children, isValidElement, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, RefreshControl, StyleSheet, View } from "react-native";
import Animated, { FadeInUp, interpolate, runOnJS, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { duration, scaled, space } from "@crew/design-tokens";
import { useT } from "@/i18n";
import { useTheme } from "@/theme";
import { IconButton } from "./Button";
import { PullGlass } from "./PullGlass";
import { Text } from "./Text";
import { ToastHost } from "./Toast";
import { BrandMark } from "./BrandMark";
import { haptic } from "@/motion/haptics";
import { useKeyboardShown } from "./useKeyboardShown";
import { PULL_DISTANCE, pullProgress } from "./pure/pullProgress";
import { useScreenSpacing } from "./layout";

interface Props {
  /** Dashboards and master/detail workspaces can use the full tablet width. */
  wide?: boolean;
  title?: string;
  /** The app's icon and name above the title, on the screens people screenshot and share. */
  brand?: boolean;
  back?: boolean;
  trailing?: ReactNode;
  children: ReactNode;
  /** Pinned under the scroll view, above the home indicator. */
  footer?: ReactNode;
  withToasts?: boolean;
  /** MOT-10: pull to refresh. The screen shows the filling glass until the promise settles. */
  onRefresh?: () => Promise<unknown>;
  /** Off while a hold is running, so a small slide of the finger does not turn into a scroll. */
  scrollEnabled?: boolean;
}

export function Screen({ title, brand, back, trailing, children, footer, withToasts, onRefresh, scrollEnabled = true, wide = false }: Props) {
  const [refreshing, setRefreshing] = useState(false);
  const theme = useTheme();
  const i18n = useT();
  const insets = useSafeAreaInsets();
  // iOS draws the tab bar as a floating capsule over the screen: whatever sits at the bottom of a
  // tab (a pinned button, the end of the list, a toast) goes above it, not under it.
  // With the keyboard up the footer sits right on it: no home indicator nor tab bar to clear.
  const keyboard = useKeyboardShown();
  const spacing = useScreenSpacing({ footer: !!footer, keyboard });
  // The band under the status bar fills in once content scrolls under the clock.
  const scrollY = useSharedValue(0);
  // MOT-10, iOS: the refresh starts when the finger lets go of a full glass, never before and
  // never on a glass short of full, so what is felt and seen always matches what happens.
  const armed = useSharedValue(false);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
    onEndDrag: (event) => {
      if (armed.value && event.contentOffset.y <= -PULL_DISTANCE) runOnJS(startRefresh)();
      armed.value = false;
    },
  });
  const band = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.value, [0, 16], [0, 1], "clamp") }));
  // MOT-10: on iOS the pull shows as a filling glass and the system spinner stays hidden. Android's
  // list does not scroll past its top, so it keeps the native spinner, tinted amber.
  const customPull = Platform.OS === "ios";
  // MOT-10, iOS: the pull is felt as well as seen. A light tick each third of the glass while it
  // fills, a firmer one when it lets go and the refresh starts, then success or a warning when the
  // answer comes. Ticks re-arm only once the list is back at its top.
  const pullStep = useSharedValue(0);
  useAnimatedReaction(
    () => (onRefresh && customPull && !refreshing ? Math.min(3, Math.floor((pullProgress(scrollY.value) * 3) + 0.0001)) : 0),
    (step, previous) => {
      if (step === 0) {
        pullStep.value = 0;
        armed.value = false;
      } else if (previous !== null && step > previous && step > pullStep.value) {
        pullStep.value = step;
        // The last third arms the refresh: a firmer click says "let go now".
        if (step === 3) {
          armed.value = true;
          runOnJS(haptic.pullArmed)();
        } else runOnJS(haptic.pullTick)();
      } else if (previous !== null && step < 3 && previous === 3) {
        // Pushed back under full before letting go: disarmed, felt as a light tick.
        armed.value = false;
        pullStep.value = step;
        runOnJS(haptic.pullTick)();
      }
    },
    [refreshing],
  );
  function startRefresh() {
    if (!onRefresh || refreshing) return;
    setRefreshing(true);
    haptic.pullRelease();
    const shown = Date.now();
    // The glass gets at least one fill to be seen, even when the answer is instant.
    const settle = () => new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, MIN_REFRESH_MS - (Date.now() - shown))));
    void onRefresh()
      .then(async () => {
        await settle();
        haptic.confirmed();
      })
      .catch(async () => {
        await settle();
        haptic.error();
      })
      .finally(() => setRefreshing(false));
  }
  return (
    // QOL-08: the keyboard never covers the field being typed, and the footer button rides above it.
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={[styles.screen, { backgroundColor: theme.bg }]}>
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        scrollEnabled={scrollEnabled}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={
          onRefresh && !customPull ? (
            <RefreshControl
              refreshing={refreshing}
              tintColor={theme.amber}
              colors={[theme.amber]}
              progressBackgroundColor={theme.surface}
              onRefresh={() => {
                setRefreshing(true);
                haptic.pullRelease();
                void onRefresh()
                  .then(() => haptic.confirmed())
                  .catch(() => haptic.error())
                  .finally(() => setRefreshing(false));
              }}
            />
          ) : undefined
        }
        contentContainerStyle={[styles.content, { maxWidth: wide ? 1280 : 760, paddingLeft: spacing.left, paddingRight: spacing.right, paddingTop: spacing.top, paddingBottom: spacing.bottom }]}
      >
        {brand || title || back || trailing ? <View style={styles.header}>
          {brand ? <BrandMark /> : null}
          {title || back || trailing ? <View style={styles.top}>
            {back ? <IconButton icon="back" accessibilityLabel={i18n.t("common.back")} onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))} /> : null}
            {title ? <Text variant="h1" accessibilityRole="header" style={styles.title}>{title}</Text> : <View style={styles.title} />}
            {trailing}
          </View> : null}
        </View> : null}
        {/* Blocks rise into place one after the other when the screen opens (Reduce Motion: none). */}
        {Children.toArray(children).map((child, index) => (
          <Block
            key={isValidElement(child) && child.key != null ? child.key : index}
            index={index}
            gap={spacing.sectionGap}
            first={index === 0 && !(brand || title || back || trailing)}
          >
            {child}
          </Block>
        ))}
      </Animated.ScrollView>
      {onRefresh && customPull ? <PullGlass scrollY={scrollY} refreshing={refreshing} top={insets.top + 10} /> : null}
      <Animated.View
        pointerEvents="none"
        style={[styles.band, { height: insets.top, backgroundColor: theme.bg, borderBottomColor: theme.line }, band]}
      />
      {footer ? <View style={[styles.footer, { maxWidth: wide ? 1280 : 760, paddingLeft: spacing.left, paddingRight: spacing.right, paddingBottom: spacing.footerBottom }]}>{footer}</View> : null}
      {withToasts ? <ToastHost bottomOffset={insets.bottom + 24 + spacing.tabOverlay} /> : null}
    </KeyboardAvoidingView>
  );
}

/**
 * Native blocks rise into place. Web blocks stay in a plain View: transforms caused blank holes
 * in Safari, and swapping an animated wrapper for a View after entry remounted forms and maps.
 */
function Block({ index, gap, first, children }: { index: number; gap: number; first: boolean; children: ReactNode }) {
  // The space above a block is a gap after this flat line, inside the block: a banner with nothing to
  // say renders null and takes no room, and a fragment (a settings page, say) keeps its own gaps.
  const line = first ? null : <View />;
  if (Platform.OS === "web")
    return (
      <View style={{ gap }}>
        {line}
        {children}
      </View>
    );
  return (
    <Animated.View
      style={{ gap }}
      entering={FadeInUp.delay(scaled(Math.min(index, 8) * 45))
        .duration(duration.enter)
        .withInitialValues({ opacity: 0, transform: [{ translateY: 12 }] })}
    >
      {line}
      {children}
    </Animated.View>
  );
}

/** Shortest time the refresh glass stays, so one fill is always seen. */
const MIN_REFRESH_MS = 900;

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { width: "100%", alignSelf: "center", paddingHorizontal: space.screenX },
  header: { gap: 12 },
  title: { flex: 1, minWidth: 0 },
  top: { flexDirection: "row", alignItems: "center", gap: 12 },
  footer: { width: "100%", alignSelf: "center", paddingHorizontal: space.screenX, paddingTop: 12 },
  band: { position: "absolute", top: 0, left: 0, right: 0, borderBottomWidth: StyleSheet.hairlineWidth },
});
