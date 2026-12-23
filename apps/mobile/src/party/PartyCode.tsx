import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Share, StyleSheet, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import Animated, { FadeIn } from "react-native-reanimated";
import { duration, palette } from "@crew/design-tokens";
import { useT } from "@/i18n";
import { haptic } from "@/motion/haptics";
import { createPartyInvite, type Party } from "@/server/crewData";
import { showFailure } from "@/server/errors";
import { useLevelNow } from "@/state/levelNow";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/controls";
import { useCopy } from "@/ui/Copyable";
import { Text } from "@/ui/Text";

/**
 * How people come in: they scan this phone. It starts open when that is the only thing left to do
 * (alone at a party without a crew) or what was asked for; one tap away otherwise.
 */
export function PartyCode({ party, startOpen }: { party: Party; startOpen: boolean }) {
  const i18n = useT();
  const copy = useCopy();
  const height = useLevelNow((state) => state.level) >= 2 ? 64 : 48;
  const [invite, setInvite] = useState<{ code: string; url: string } | null>(null);
  // Open before the code is there: its place is kept, so nothing slides under a thumb when it comes.
  const [open, setOpen] = useState(startOpen);

  const load = useCallback(
    (asked: boolean) => {
      createPartyInvite(party.id)
        .then(setInvite)
        .catch((error: unknown) => {
          setOpen(false);
          if (asked) showFailure(i18n)(error);
        });
    },
    [party.id, i18n],
  );
  useEffect(() => {
    if (startOpen) load(false);
    // Only how the screen started decides; people coming in must not close it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!open)
    return (
      <Button
        label={i18n.t("partyCode.open")}
        icon="qr"
        variant="outline"
        height={height}
        onPress={() => {
          haptic.select();
          setOpen(true);
          if (!invite) load(true);
        }}
      />
    );
  return (
    <Panel>
      <View style={styles.block}>
        <Text variant="h3" align="center">
          {i18n.t("partyCode.title")}
        </Text>
        <View style={styles.qr} accessible accessibilityRole="image" accessibilityLabel={invite ? `${i18n.t("partyCode.title")} : ${[...invite.code].join(" ")}` : i18n.t("partyCode.title")}>
          {invite ? (
            <Animated.View entering={FadeIn.duration(duration.enter)}>
              <QRCode value={invite.url} size={196} backgroundColor={palette.dark.text} color={palette.accent.onAccent} />
            </Animated.View>
          ) : (
            <ActivityIndicator color={palette.accent.onAccent} />
          )}
        </View>
        {/* Read out loud across a table to whoever cannot scan. */}
        <Text variant="h2" selectable align="center" style={styles.code} onLongPress={() => (invite ? copy.copy(invite.code) : undefined)} accessibilityHint={i18n.t("common.copyHint")}>
          {invite?.code ?? " "}
        </Text>
        <Text variant="small" align="center">
          {copy.copied ? i18n.t("crew.copied") : i18n.t("partyCode.code")}
        </Text>
        <View style={styles.actions}>
          <Button
            label={i18n.t("crew.shareLink")}
            icon="share"
            variant="secondary"
            height={height}
            style={styles.flex}
            disabled={!invite}
            onPress={() => (invite ? void Share.share({ message: i18n.t("partyCode.share", { party: party.name, url: invite.url }) }).catch(() => undefined) : undefined)}
          />
          <Button
            label=""
            icon="x"
            variant="outline"
            height={height}
            style={[styles.close, { width: height }]}
            accessibilityLabel={i18n.t("partyCode.hide")}
            onPress={() => {
              haptic.select();
              setOpen(false);
            }}
          />
        </View>
      </View>
    </Panel>
  );
}

const styles = StyleSheet.create({
  block: { alignItems: "center", gap: 12 },
  // Dark on light whatever the theme: a camera reads it across a table.
  qr: { width: 224, height: 224, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: palette.dark.text },
  code: { fontSize: 28, lineHeight: 34, letterSpacing: 5 },
  actions: { flexDirection: "row", gap: 10, alignSelf: "stretch" },
  flex: { flex: 1 },
  close: { paddingHorizontal: 0 },
});
