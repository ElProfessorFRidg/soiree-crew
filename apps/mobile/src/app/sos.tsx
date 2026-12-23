import { useEffect, useRef, useState } from "react";
import { router } from "expo-router";
import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";
import { palette, scaled } from "@crew/design-tokens";
import { countryRules } from "@crew/units";
import { useT } from "@/i18n";
import { haptic } from "@/motion/haptics";
import { useCrewData, useLiveParty } from "@/server/crewData";
import { cancelMySos, refreshSos, useRadar } from "@/server/radarData";
import { closeSosAlert, raiseSos, retrySos, useSosAlert } from "@/server/sosAlert";
import { showFailure } from "@/server/errors";
import { confirmAction } from "@/ui/confirm";
import { mapUrl } from "@/party/NightAlerts";
import { peopleText, sosReach } from "@/party/sosReach";
import { UnwellButton } from "@/party/UnwellBanner";
import { useSession } from "@/server/session";
import { useLiveBac, useNow, useUiLevel } from "@/state/hooks";
import { useAppStore } from "@/state/store";
import { useTheme } from "@/theme";
import { Button } from "@/ui/Button";
import { Panel, Row } from "@/ui/controls";
import { Icon } from "@/ui/Icon";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";

const HOLD_MS = 2_000;
const COUNTDOWN_S = 5;
const RING = 220;
const STROKE = 10;
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

function call(number: string) {
  haptic.heavy();
  void Linking.openURL(`tel:${number}`);
}

/** N-28: a text to the emergency contact, with the position when the phone has one. */
function text(phone: string, body: string) {
  haptic.heavy();
  // iOS reads the body after "&", Android after "?".
  const separator = Platform.OS === "ios" ? "&" : "?";
  void Linking.openURL(`sms:${phone}${separator}body=${encodeURIComponent(body)}`);
}

/**
 * N-28. At levels 0 and 1 the call needs a 2 s hold, so a pocket tap never dials.
 * At levels 2 and 3 a long press is not allowed (ADP-04), so one tap starts a
 * 5 s countdown with a big cancel button (decision D-07).
 */
export default function SosScreen() {
  const i18n = useT();
  const theme = useTheme();
  const now = useNow();
  const live = useLiveBac(now);
  const { level } = useUiLevel(live?.estimate.bac ?? 0, now);
  const country = useAppStore((state) => state.preferences.legalCountry);
  const rules = countryRules(country);
  const primary = rules.emergency.ambulance ?? rules.emergency.primary;
  const session = useSession((state) => state.session);
  const liveParty = useLiveParty();
  const crews = useCrewData((state) => state.crews);
  const { status, location, reached } = useSosAlert();
  // Nobody to tell in the app: the big button calls for help instead of promising an alert.
  const reach = sosReach(session?.userId, crews, liveParty);
  const alerts = reach.length > 0;
  const names = peopleText(reach, i18n);
  const sending = status === "sending";
  const [holding, setHolding] = useState(false);
  const mine = useRadar((state) => state.mine);
  const contact = useAppStore((state) => state.emergencyContact);
  useEffect(() => {
    // An alert sent from another of my phones can be called off from here too.
    if (session) void refreshSos().catch(() => undefined);
  }, [session]);
  // Once read here, "sent" has done its job; a failure stays, and follows the person out (SosAlertNotice).
  useEffect(
    () => () => {
      if (useSosAlert.getState().status === "sent") closeSosAlert();
    },
    [],
  );

  /** N-28: the hold alerts my people (with the location when allowed); with nobody to tell it calls for help. */
  const trigger = () => {
    if (!alerts) {
      call(primary);
      return;
    }
    haptic.heavy();
    void raiseSos(liveParty?.party.id);
  };

  const progress = useSharedValue(0);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ticker = useRef<ReturnType<typeof setInterval> | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);

  useEffect(
    () => () => {
      if (holdTimer.current) clearTimeout(holdTimer.current);
      if (ticker.current) clearInterval(ticker.current);
    },
    [],
  );

  useEffect(() => {
    if (countdown === null) return;
    if (countdown === 0) {
      setCountdown(null);
      trigger();
      return;
    }
    const timer = setTimeout(
      () => setCountdown((s) => (s === null ? null : s - 1)),
      1_000,
    );
    return () => clearTimeout(timer);
  }, [countdown, primary]);

  const circumference = Math.PI * (RING - STROKE);
  const ringProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference * (1 - progress.value),
  }));

  const startHold = () => {
    if (sending) return;
    setHolding(true);
    progress.value = withTiming(1, {
      duration: HOLD_MS,
      easing: Easing.linear,
    });
    let ticks = 0;
    ticker.current = setInterval(() => {
      ticks += 1;
      haptic.holdTick();
      if (ticks >= 4 && ticker.current) clearInterval(ticker.current);
    }, HOLD_MS / 4);
    holdTimer.current = setTimeout(trigger, HOLD_MS);
  };
  const endHold = () => {
    setHolding(false);
    cancelAnimation(progress);
    progress.value = withTiming(0, { duration: scaled(200) });
    if (holdTimer.current) clearTimeout(holdTimer.current);
    if (ticker.current) clearInterval(ticker.current);
  };

  const holdMode = level < 2;

  /** N-28: the sender calls it off; every banner in the crew goes. */
  const callOff = () =>
    void confirmAction({ title: i18n.t("sosAlert.cancelSentConfirm"), confirmLabel: i18n.t("sosAlert.cancelSent"), cancelLabel: i18n.t("sosAlert.keepSent") }).then((ok) => {
      if (!ok) return;
      haptic.confirmed();
      void cancelMySos()
        .then(() => {
          if (useSosAlert.getState().status === "sent") closeSosAlert();
        })
        .catch(showFailure(i18n));
    });

  return (
    <Screen back title={i18n.t("sos.title")} scrollEnabled={!holding} withToasts>
      {mine.length ? (
        <Panel tint="danger" style={styles.mine}>
          <Text variant="h3">{i18n.t("sosAlert.mineOpen")}</Text>
          <Button label={i18n.t("sosAlert.cancelSent")} variant="secondary" height={52} onPress={callOff} />
        </Panel>
      ) : null}
      <View style={styles.center}>
        {holdMode ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              alerts ? i18n.t("sosAlert.alertA11y", { names }) : i18n.t("sos.holdA11y")
            }
            onPressIn={startHold}
            onPressOut={endHold}
            accessibilityState={{ busy: sending }}
            // A shaky thumb can drift well off the ring without cancelling the hold.
            pressRetentionOffset={{ top: 80, bottom: 80, left: 80, right: 80 }}
            style={styles.ringButton}
          >
            <Svg width={RING} height={RING} style={StyleSheet.absoluteFill}>
              <Circle
                cx={RING / 2}
                cy={RING / 2}
                r={(RING - STROKE) / 2}
                stroke={palette.tint.dangerBg}
                strokeWidth={STROKE}
                fill="none"
              />
              <AnimatedCircle
                cx={RING / 2}
                cy={RING / 2}
                r={(RING - STROKE) / 2}
                stroke={theme.danger}
                strokeWidth={STROKE}
                strokeLinecap="round"
                fill="none"
                strokeDasharray={`${circumference} ${circumference}`}
                animatedProps={ringProps}
                transform={`rotate(-90 ${RING / 2} ${RING / 2})`}
              />
            </Svg>
            <View style={[styles.core, { backgroundColor: theme.danger }]}>
              <Icon name={alerts ? "alert" : "phone"} size={40} color={theme.onAccent} />
              <Text variant="h2" color={theme.onAccent}>
                {alerts ? i18n.t("sosAlert.disc") : primary}
              </Text>
            </View>
          </Pressable>
        ) : countdown === null ? (
          <Button
            label={
              sending
                ? i18n.t("common.sending")
                : alerts
                  ? i18n.t("sosAlert.tapToAlert")
                  : i18n.t("sos.tap", { number: primary })
            }
            icon={alerts ? "alert" : "phone"}
            variant="danger"
            height={104}
            fontSize={24}
            iconSize={30}
            loading={sending}
            style={styles.wide}
            onPress={() => {
              haptic.heavy();
              setCountdown(COUNTDOWN_S);
            }}
          />
        ) : (
          <View style={[styles.wide, styles.countdown]}>
            <Text
              variant="h2"
              align="center"
              accessibilityLiveRegion="assertive"
            >
              {alerts
                ? i18n.t("sosAlert.countdown", { seconds: countdown })
                : i18n.t("sos.countdown", { seconds: countdown })}
            </Text>
            <Button
              label={alerts ? i18n.t("sosAlert.cancel") : i18n.t("sos.cancel")}
              variant="secondary"
              height={104}
              fontSize={24}
              onPress={() => setCountdown(null)}
            />
          </View>
        )}
        {sending && holdMode ? (
          <View style={styles.sending}>
            <ActivityIndicator color={theme.text} />
            <Text variant="h2" accessibilityLiveRegion="assertive">
              {i18n.t("common.sending")}
            </Text>
          </View>
        ) : null}
        {holdMode && status === "idle" ? (
          <Text align="center">
            {alerts ? i18n.t("sosAlert.holdToAlert", { names }) : i18n.t("sos.hold")}
          </Text>
        ) : alerts && status === "idle" ? (
          <Text variant="h3" align="center">
            {names}
          </Text>
        ) : null}
        {status === "failed" || status === "nobody" ? (
          <View style={[styles.wide, styles.failed]}>
            <Text
              variant="h2"
              align="center"
              color={theme.dangerText}
              accessibilityLiveRegion="assertive"
            >
              {i18n.t(`sosAlert.${status}`)}
            </Text>
            {status === "failed" ? (
              <Button
                label={i18n.t("common.retry")}
                variant="secondary"
                height={64}
                fontSize={20}
                onPress={() => {
                  haptic.heavy();
                  void retrySos();
                }}
              />
            ) : null}
            <Button
              label={i18n.t("party.callEmergency", { number: primary })}
              icon="phone"
              variant="danger"
              height={64}
              onPress={() => call(primary)}
            />
          </View>
        ) : status === "sent" ? (
          <Text variant="h2" align="center" accessibilityLiveRegion="assertive">
            {reached.length ? i18n.t("sosAlert.sent", { names: peopleText(reached, i18n) }) : i18n.t("sosAlert.sentPlain")}{" "}
            {location
              ? i18n.t("sosAlert.withLocation")
              : i18n.t("sosAlert.withoutLocation")}
          </Text>
        ) : null}
      </View>

      <UnwellButton />

      {contact ? (
        <>
          <Text variant="label">{i18n.t("sos.contact")}</Text>
          <Panel>
            <Row title={i18n.t("sos.callContact", { name: contact.name })} subtitle={contact.phone} onPress={() => call(contact.phone)} />
            <Row
              title={i18n.t("sos.textContact", { name: contact.name })}
              subtitle={location ? i18n.t("sos.textWithPlace") : undefined}
              onPress={() => text(contact.phone, location ? `${i18n.t("sos.textBody")} ${mapUrl(location)}` : i18n.t("sos.textBody"))}
              last
            />
          </Panel>
        </>
      ) : (
        <Button label={i18n.t("sos.addContact")} variant="outline" height={44} onPress={() => router.push("/(tabs)/me")} />
      )}

      <Text variant="label">{i18n.t("sos.numbers")}</Text>
      <Panel>
        {rules.emergency.ambulance ? (
          <Row
            title={i18n.t("sos.ambulance")}
            subtitle={rules.emergency.ambulance}
            onPress={() => call(rules.emergency.ambulance!)}
          />
        ) : null}
        {rules.emergency.police ? (
          <Row
            title={i18n.t("sos.police")}
            subtitle={rules.emergency.police}
            onPress={() => call(rules.emergency.police!)}
          />
        ) : null}
        {rules.emergency.fire ? (
          <Row
            title={i18n.t("sos.fire")}
            subtitle={rules.emergency.fire}
            onPress={() => call(rules.emergency.fire!)}
          />
        ) : null}
        {rules.emergency.eu112 && primary !== "112" ? (
          <Row
            title={i18n.t("sos.europe")}
            subtitle="112"
            onPress={() => call("112")}
            last
          />
        ) : !rules.emergency.ambulance ? (
          <Row
            title={i18n.t("sos.ambulance")}
            subtitle={primary}
            onPress={() => call(primary)}
            last
          />
        ) : null}
      </Panel>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", gap: 16, paddingVertical: 12 },
  ringButton: {
    width: RING,
    height: RING,
    alignItems: "center",
    justifyContent: "center",
  },
  core: {
    width: RING - 44,
    height: RING - 44,
    borderRadius: RING,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  wide: { alignSelf: "stretch" },
  mine: { gap: 10 },
  countdown: { gap: 16 },
  failed: { gap: 12 },
  sending: { flexDirection: "row", alignItems: "center", gap: 10 },
});
