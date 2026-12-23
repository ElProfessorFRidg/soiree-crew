import { useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { radius } from "@crew/design-tokens";
import { useT } from "@/i18n";
import { haptic } from "@/motion/haptics";
import { useSession } from "@/server/session";
import { useAppStore } from "@/state/store";
import { openAppSettings } from "@/system/permissions";
import { useTheme } from "@/theme";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/controls";
import { Text } from "@/ui/Text";
import { showToast } from "@/ui/Toast";
import { ProfileFields, type ProfileDraft } from "@/profile/ProfileFields";
import { ageFromBirthDate } from "./flow";
import { pickProfilePhoto } from "./profilePhoto";

// O-04: the photo and the body profile of the arrival flow.

/** O-04: the photo, optional. Sent with the account; the camera or the library asks after its own explanation. */
export function PhotoStep({ photo, onChange, personId, name }: { photo: string | null; onChange: (photo: string | null) => void; personId: string; name: string }) {
  const i18n = useT();
  const theme = useTheme();
  const [busy, setBusy] = useState<"camera" | "library" | null>(null);
  const pick = async (source: "camera" | "library") => {
    setBusy(source);
    try {
      const result = await pickProfilePhoto(source);
      if ("photo" in result) {
        haptic.confirmed();
        onChange(result.photo);
      } else if ("refused" in result) {
        showToast({
          message: i18n.t("journey.photoDenied"),
          durationMs: 8_000,
          ...(result.refused === "settings"
            ? {
                action: {
                  label: i18n.t("common.openSettings"),
                  onPress: openAppSettings,
                },
              }
            : {}),
        });
      }
    } catch {
      showToast({ tone: "danger", message: i18n.t("journey.photoDenied") });
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <Text variant="h1">{i18n.t("journey.photoTitle")}</Text>
      <Text muted>{i18n.t("journey.photoWhy")}</Text>
      <View style={styles.photo}>
        {photo ? (
          <Image source={{ uri: photo }} style={[styles.image, { borderColor: theme.amber }]} accessibilityIgnoresInvertColors />
        ) : (
          <Avatar personId={personId} name={name || "?"} size={132} />
        )}
      </View>
      <Button label={i18n.t("journey.photoTake")} variant="secondary" icon="camera" height={52} loading={busy === "camera"} disabled={busy !== null} onPress={() => void pick("camera")} />
      <Button label={i18n.t("journey.photoPick")} variant="secondary" icon="image" height={52} loading={busy === "library"} disabled={busy !== null} onPress={() => void pick("library")} />
      {photo ? <Button label={i18n.t("journey.photoRemove")} variant="outline" height={44} onPress={() => onChange(null)} /> : null}
    </>
  );
}

/**
 * O-04: weight, body model and optional height, each with one line on why it is asked. The age
 * comes from the date of birth given earlier, so it is not asked a second time.
 */
export function BacStep({ draft, onChange, birthDate }: { draft: ProfileDraft; onChange: (next: ProfileDraft) => void; birthDate: string | null }) {
  const i18n = useT();
  const age = birthDate ? ageFromBirthDate(birthDate, Date.now()) : null;
  return (
    <>
      <Text variant="h1">{i18n.t("journey.bacTitle")}</Text>
      <ProfileFields
        draft={draft}
        onChange={onChange}
        reasons={{ weight: i18n.t("journey.bacWeight"), body: i18n.t("journey.bacSex"), height: i18n.t("journey.bacHeight") }}
      />
      {age !== null ? (
        <Panel>
          <Text variant="small">{i18n.t("journey.bacAge", { age })}</Text>
        </Panel>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  photo: { alignItems: "center", paddingVertical: 8 },
  image: { width: 132, height: 132, borderRadius: radius.pill, borderWidth: 2 },
});
