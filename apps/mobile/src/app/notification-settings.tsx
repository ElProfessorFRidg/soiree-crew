import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useT } from "@/i18n";
import { formatClock } from "@/i18n/format";
import { CHANNEL_ICONS } from "@/notify/channels";
import { CHANNELS, NOTIFICATION_KINDS, isKind, type Channel, type NotificationKind } from "@/notify/inbox";
import { REMOTE_PUSH } from "@/notify/remote";
import { api } from "@/server/api";
import { showFailure } from "@/server/errors";
import { setPartyReminder } from "@/server/calendarData";
import { useAppStore } from "@/state/store";
import { useTheme } from "@/theme";
import { Button } from "@/ui/Button";
import { Panel, Row, Switch } from "@/ui/controls";
import { Icon } from "@/ui/Icon";
import { Loading, useLoading } from "@/ui/Loading";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";

interface Settings {
  kinds: { kind: string; channel: string; safety: boolean; on: boolean }[];
  mutedParties: { partyId: string; name: string; until: number }[];
}

/** N-35: per-type switches, grouped by the six channels (QOL-30), and the parties muted for now. */
export default function NotificationSettingsScreen() {
  const i18n = useT();
  const theme = useTheme();
  const hourCycle = useAppStore((state) => state.preferences.hourCycle);
  const [settings, setSettings] = useState<Settings | null>(null);
  const offline = showFailure(i18n);

  const { problem, follow } = useLoading();
  const load = () =>
    follow(
      api<Settings>("/v1/notifications/settings").then((loaded) => {
        setSettings(loaded);
        const reminder = loaded.kinds.find((k) => k.kind === "partySoon");
        if (reminder) setPartyReminder(reminder.on);
      }),
    );
  useEffect(() => {
    void load();
  }, []);

  const toggle = (kind: NotificationKind, on: boolean) => {
    if (!settings) return;
    const before = settings;
    // Optimistic: the switch moves at once and comes back if the server refuses.
    setSettings({ ...settings, kinds: settings.kinds.map((k) => (k.kind === kind ? { ...k, on } : k)) });
    // The phone's own reminder obeys the same switch.
    if (kind === "partySoon") setPartyReminder(on);
    api("/v1/notifications/settings", { method: "PUT", body: { types: { [kind]: on } } }).catch((error: unknown) => {
      setSettings(before);
      if (kind === "partySoon") setPartyReminder(!on);
      offline(error);
    });
  };

  const unmute = (partyId: string) => {
    if (!settings) return;
    setSettings({ ...settings, mutedParties: settings.mutedParties.filter((m) => m.partyId !== partyId) });
    api(`/v1/parties/${partyId}/mute`, { method: "DELETE" }).catch((error: unknown) => {
      offline(error);
      void load();
    });
  };

  const byChannel = (channel: Channel) =>
    (settings?.kinds ?? []).filter((k): k is Settings["kinds"][number] & { kind: NotificationKind } => k.channel === channel && isKind(k.kind)).sort(
      (a, b) => NOTIFICATION_KINDS.indexOf(a.kind) - NOTIFICATION_KINDS.indexOf(b.kind),
    );

  return (
    <Screen back title={i18n.t("notify.settingsOpen")} withToasts onRefresh={load}>
      <Text variant="small">{i18n.t("notify.settingsHint")}</Text>
      {REMOTE_PUSH ? null : <Text variant="small">{i18n.t("notify.pushOff")}</Text>}
      {settings
        ? CHANNELS.map((channel) => {
            const kinds = byChannel(channel);
            if (!kinds.length) return null;
            return (
              <View key={channel} style={styles.group}>
                <View style={styles.label}>
                  <Icon name={CHANNEL_ICONS[channel]} size={18} color={theme.textMuted} />
                  <Text variant="label">{i18n.t(`notify.channels.${channel}`)}</Text>
                </View>
                {/* Said once for the group: these ring whatever is chosen, so there is nothing to switch. */}
                {kinds.every((k) => k.safety) ? <Text variant="small">{i18n.t("notify.safetyLocked")}</Text> : null}
                <Panel>
                  {kinds.map((k) => (
                    <View key={k.kind} style={styles.switchRow}>
                      <Text variant="h3" style={styles.flex}>
                        {i18n.t(`notify.kinds.${k.kind}`)}
                      </Text>
                      {k.safety ? (
                        <Icon name="check" color={theme.okText} />
                      ) : (
                        <Switch value={k.on} onValueChange={(on) => toggle(k.kind, on)} accessibilityLabel={i18n.t(`notify.kinds.${k.kind}`)} />
                      )}
                    </View>
                  ))}
                </Panel>
              </View>
            );
          })
        : <Loading problem={problem} onRetry={load} />}
      {settings?.mutedParties.length ? (
        <View style={styles.group}>
          <Text variant="label">{i18n.t("notify.mutedParties")}</Text>
          <Panel>
            {settings.mutedParties.map((m, index) => (
              <Row
                key={m.partyId}
                title={m.name}
                subtitle={i18n.t("notify.mutedUntil", { time: formatClock(m.until, i18n.language, hourCycle) })}
                trailing={<Button label={i18n.t("notify.unmute")} variant="outline" height={40} onPress={() => unmute(m.partyId)} />}
                last={index === settings.mutedParties.length - 1}
              />
            ))}
          </Panel>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  label: { flexDirection: "row", alignItems: "center", gap: 8 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  flex: { flex: 1 },
});
