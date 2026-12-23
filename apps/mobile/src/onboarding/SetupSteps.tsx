import { useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { radius } from "@crew/design-tokens";
import { useT } from "@/i18n";
import { haptic } from "@/motion/haptics";
import { VisibilityPicker } from "@/profile/VisibilityPicker";
import { showFailure } from "@/server/errors";
import { useTheme } from "@/theme";
import { Avatar } from "@/ui/Avatar";
import { Icon } from "@/ui/Icon";
import { Text } from "@/ui/Text";
import { chooseAudience } from "./pendingAudiences";
import { VISIBILITY_ITEMS, type Audience, type VisibilityKey } from "./visibility";

// PROF-01, PROF-02: the five visibility screens and the closing card.

/**
 * One visibility screen. The choice is kept in the draft and sent to the server as soon as it is
 * tapped, so a closed app has already stored it; without network it leaves later. The server enforces it on every read.
 */
export function VisibilityStep({
  item,
  value,
  onChange,
  name,
  personId,
  note,
}: {
  item: VisibilityKey;
  value: Audience | undefined;
  onChange: (audience: Audience | undefined) => void;
  name: string;
  personId: string;
  note: boolean;
}) {
  const i18n = useT();
  const [busy, setBusy] = useState(false);
  const failed = showFailure(i18n);
  const choose = (audience: Audience) => {
    if (busy) return;
    haptic.select();
    const previous = value;
    onChange(audience);
    setBusy(true);
    void chooseAudience(item, audience)
      .catch((error) => {
        onChange(previous);
        failed(error);
      })
      .finally(() => setBusy(false));
  };
  return (
    <>
      <VisibilityPicker item={item} value={value} onChange={choose} mode="flow" name={name} personId={personId} busy={busy} />
      {note ? <Text variant="small">{i18n.t("journey.privateNote")}</Text> : null}
    </>
  );
}

/** The finished profile, as the card the person leaves with. Only what was answered is on it. */
export function ClosingStep({
  name,
  username,
  personId,
  photo,
  age,
  visibility,
}: {
  name: string;
  username: string | null;
  personId: string;
  photo: string | null;
  age: number | null;
  visibility: Partial<Record<VisibilityKey, Audience>>;
}) {
  const i18n = useT();
  const theme = useTheme();
  const label = (audience: Audience) =>
    audience === "me" ? i18n.t("people.audienceMe") : audience === "crews" ? i18n.t("people.audienceCrews") : audience === "friends" ? i18n.t("people.audienceFriends") : i18n.t("people.audienceEveryone");
  const answered = VISIBILITY_ITEMS.filter((item) => visibility[item.key] !== undefined);
  return (
    <>
      <Text variant="h1">{i18n.t("journey.closingTitle", { name })}</Text>
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.line }]}>
        <View style={styles.head}>
          {photo ? <Image source={{ uri: photo }} style={[styles.photo, { borderColor: theme.amber }]} accessibilityIgnoresInvertColors /> : <Avatar personId={personId} name={name} size={64} ring={theme.amber} />}
          <View style={styles.flex}>
            <Text variant="h2">{name}</Text>
            {username ? <Text variant="small">@{username}</Text> : null}
            {age !== null ? <Text variant="small">{i18n.t("journey.cardAge", { age })}</Text> : null}
          </View>
        </View>
        {answered.map((item) => (
          <View key={item.key} style={[styles.line, { borderTopColor: theme.line }]}>
            <Icon name={item.icon} size={18} color={theme.textMuted} />
            <Text variant="small" style={styles.flex}>
              {i18n.t(`journey.short.${item.key}`)}
            </Text>
            <Text variant="small" color={visibility[item.key] === "me" ? theme.textMuted : theme.amberText}>
              {label(visibility[item.key]!)}
            </Text>
          </View>
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12, padding: 16, borderRadius: radius.card, borderWidth: 1 },
  head: { flexDirection: "row", alignItems: "center", gap: 14 },
  photo: { width: 64, height: 64, borderRadius: radius.pill, borderWidth: 2 },
  line: { flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  flex: { flex: 1 },
});
