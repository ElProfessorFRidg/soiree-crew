import { StyleSheet, View } from "react-native";
import { useT } from "@/i18n";
import { RelativeTime } from "@/ui/RelativeTime";
import { showFailure } from "@/server/errors";
import { resolveSos, useRadar } from "@/server/radarData";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/controls";
import { useTheme } from "@/theme";
import { Text } from "@/ui/Text";
import { useAppStore } from "@/state/store";
import { openDirections } from "@/venues/directions";

/** A crew member's SOS (N-28), shown at the top of the Party and Crew screens until someone marks it sorted. */
export function SosBanner() {
  const theme = useTheme();
  const i18n = useT();
  const alerts = useRadar((state) => state.sos);
  const mapsApp = useAppStore((state) => state.preferences.mapsApp);
  if (!alerts.length) return null;
  return (
    <>
      {alerts.map((alert) => (
        <Panel key={alert.id} tint="danger" style={styles.panel}>
          <Text variant="h2" color={theme.tint.dangerTextStrong} accessibilityLiveRegion="assertive">
            {i18n.t("sosAlert.received", { name: alert.name })}
          </Text>
          <RelativeTime at={alert.at} variant="body" color={theme.tint.dangerText} />
          <View style={styles.actions}>
            {alert.location ? (
              <Button
                label={i18n.t("sosAlert.openMap")}
                icon="pin"
                variant="danger"
                height={52}
                style={styles.flex}
                onPress={() => void openDirections(mapsApp, { ...alert.location!, label: alert.name })}
              />
            ) : null}
            <Button label={i18n.t("sosAlert.resolve")} variant="secondary" height={52} style={styles.flex} onPress={() => void resolveSos(alert.id).catch(showFailure(i18n))} />
          </View>
        </Panel>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 8 },
  actions: { flexDirection: "row", gap: 10 },
  flex: { flex: 1 },
});
