import { useState } from "react";
import { useT } from "@/i18n";
import { haptic } from "@/motion/haptics";
import { pickProfilePhoto } from "@/onboarding/profilePhoto";
import { openAppSettings } from "@/system/permissions";
import { showToast } from "@/ui/Toast";

/** O-04: takes or picks the profile photo, and says what to do when the phone refuses. */
export function usePhotoPick(onPicked: (photo: string) => void) {
  const i18n = useT();
  const [busy, setBusy] = useState<"camera" | "library" | null>(null);
  const pick = async (source: "camera" | "library") => {
    setBusy(source);
    try {
      const result = await pickProfilePhoto(source);
      if ("photo" in result) {
        haptic.confirmed();
        onPicked(result.photo);
      } else if ("refused" in result) {
        showToast({
          message: i18n.t("journey.photoDenied"),
          durationMs: 8_000,
          ...(result.refused === "settings" ? { action: { label: i18n.t("common.openSettings"), onPress: openAppSettings } } : {}),
        });
      }
    } catch {
      showToast({ tone: "danger", message: i18n.t("journey.photoDenied") });
    } finally {
      setBusy(null);
    }
  };
  return { busy, pick };
}
