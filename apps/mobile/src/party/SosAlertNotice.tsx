import { useEffect } from "react";
import { usePathname } from "expo-router";
import { AccessibilityInfo, ActivityIndicator, Linking, Platform, StyleSheet, View } from "react-native";
import Animated, { FadeOut, SlideInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FullWindowOverlay } from "react-native-screens";
import { duration, radius, scaled, size } from "@crew/design-tokens";
import { countryRules } from "@crew/units";
import { useT } from "@/i18n";
import { easings } from "@/motion/easing";
import { haptic } from "@/motion/haptics";
import { closeSosAlert, retrySos, useSosAlert } from "@/server/sosAlert";
import { peopleText } from "@/party/sosReach";
import { useAppStore } from "@/state/store";
import { useTheme } from "@/theme";
import { Button, IconButton } from "@/ui/Button";
import { Icon } from "@/ui/Icon";
import { Text } from "@/ui/Text";
import { showToast } from "@/ui/Toast";

/**
 * N-28: my alert, followed from any screen. The SOS screen shows it itself; anywhere else a failure
 * stays here, with the way to try again, until the person deals with it.
 */
export function SosAlertNotice() {
  const i18n = useT();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const status = useSosAlert((state) => state.status);
  const country = useAppStore((state) => state.preferences.legalCountry);
  const elsewhere = usePathname() !== "/sos";

  useEffect(() => {
    if (status === "failed" || status === "nobody") {
      haptic.error();
      AccessibilityInfo.announceForAccessibility(i18n.t(`sosAlert.${status}`));
    }
    if (status === "sent" && elsewhere) {
      const { reached } = useSosAlert.getState();
      showToast({ message: reached.length ? i18n.t("sosAlert.sent", { names: peopleText(reached, i18n) }) : i18n.t("sosAlert.sentPlain") });
      closeSosAlert();
    }
    // Only a change of status counts: leaving the SOS screen repeats nothing.
  }, [status]);

  if (!elsewhere || status === "idle" || status === "sent") return null;
  const { emergency } = countryRules(country);
  const number = emergency.ambulance ?? emergency.primary;
  const notice = (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.layer]}>
      <Animated.View
        entering={SlideInDown.duration(duration.toastIn).easing(easings.out)}
        exiting={FadeOut.duration(scaled(160))}
        style={[styles.notice, { bottom: insets.bottom + 84, backgroundColor: theme.surfaceRaised }]}
      >
        {status === "sending" ? (
          <View style={styles.row}>
            <ActivityIndicator color={theme.text} />
            <Text variant="h3" style={styles.flex} accessibilityLiveRegion="assertive">
              {i18n.t("common.sending")}
            </Text>
          </View>
        ) : (
          <>
            <View style={styles.row}>
              <Icon name="alert" color={theme.dangerText} />
              <Text variant="h3" style={styles.flex} accessibilityLiveRegion="assertive">
                {i18n.t(`sosAlert.${status}`)}
              </Text>
              <IconButton icon="x" accessibilityLabel={i18n.t("common.close")} onPress={closeSosAlert} />
            </View>
            {status === "failed" ? <Button label={i18n.t("common.retry")} height={size.levelThreeTarget} fontSize={24} onPress={() => void retrySos()} /> : null}
            <Button
              label={i18n.t("party.callEmergency", { number })}
              icon="phone"
              variant="danger"
              height={64}
              onPress={() => {
                haptic.heavy();
                void Linking.openURL(`tel:${number}`);
              }}
            />
          </>
        )}
      </Animated.View>
    </View>
  );
  return Platform.OS === "ios" ? <FullWindowOverlay>{notice}</FullWindowOverlay> : notice;
}

const styles = StyleSheet.create({
  layer: { zIndex: 1000, alignItems: "center" },
  notice: { position: "absolute", width: "92%", maxWidth: 560, borderRadius: radius.toast, padding: 14, gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  flex: { flex: 1 },
});
