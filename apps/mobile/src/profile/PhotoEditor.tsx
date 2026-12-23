import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useT } from "@/i18n";
import { haptic } from "@/motion/haptics";
import { removeProfilePhoto, showProfilePhoto, uploadProfilePhoto } from "@/onboarding/profilePhoto";
import { showFailure } from "@/server/errors";
import { useSession } from "@/server/session";
import { useAppStore } from "@/state/store";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { Panel, Switch } from "@/ui/controls";
import { Text } from "@/ui/Text";
import { usePhotoPick } from "./usePhotoPick";

/** O-04, PROF-02: my photo, changed or taken away, and whether my crews and friends see it. */
export function PhotoEditor({ shown, onShown }: { shown: boolean; onShown: (shown: boolean) => void }) {
  const i18n = useT();
  const session = useSession((state) => state.session);
  const photo = useAppStore((state) => state.profilePhoto);
  const [open, setOpen] = useState(false);
  // No photo yet: the switch says beforehand what picking one does.
  const [wish, setWish] = useState(true);
  const visible = photo ? shown : wish;
  const failed = showFailure(i18n);
  const save = (next: string) => {
    const before = photo;
    useAppStore.setState({ profilePhoto: next });
    setOpen(false);
    void uploadProfilePhoto(next, visible).then(() => onShown(visible)).catch((error: unknown) => {
      useAppStore.setState({ profilePhoto: before });
      failed(error);
    });
  };
  const { busy, pick } = usePhotoPick(save);
  const remove = () => {
    const before = photo;
    useAppStore.setState({ profilePhoto: null });
    setWish(shown);
    setOpen(false);
    void removeProfilePhoto().catch((error: unknown) => {
      useAppStore.setState({ profilePhoto: before });
      failed(error);
    });
  };
  const show = (next: boolean) => {
    haptic.select();
    if (!photo) {
      setWish(next);
      return;
    }
    onShown(next);
    void showProfilePhoto(next).catch((error: unknown) => {
      onShown(!next);
      failed(error);
    });
  };
  if (!session) return null;
  return (
    <Panel>
      <View style={styles.row}>
        <Avatar personId={session.userId} name={session.displayName} size={72} />
        <Button label={i18n.t(photo ? "people.photoChange" : "people.photoAdd")} icon="camera" variant="secondary" height={48} style={styles.fill} onPress={() => setOpen(!open)} />
      </View>
      {open ? (
        <View style={styles.choices}>
          <Button label={i18n.t("journey.photoTake")} variant="outline" height={48} loading={busy === "camera"} disabled={busy !== null} onPress={() => void pick("camera")} />
          <Button label={i18n.t("journey.photoPick")} variant="outline" height={48} loading={busy === "library"} disabled={busy !== null} onPress={() => void pick("library")} />
          {photo ? <Button label={i18n.t("journey.photoRemove")} variant="outline" height={48} disabled={busy !== null} onPress={remove} /> : null}
        </View>
      ) : null}
      {photo || open ? (
        <View style={styles.row}>
          <Text variant="h3" style={styles.fill}>
            {i18n.t("people.photoShown")}
          </Text>
          <Switch value={visible} onValueChange={show} accessibilityLabel={i18n.t("people.photoShown")} />
        </View>
      ) : null}
    </Panel>
  );
}

/** Once, to someone whose photo was kept to themself until now: the crew can see it if they want. */
export function ShowPhotoCard() {
  const i18n = useT();
  const session = useSession((state) => state.session);
  const waiting = useAppStore((state) => state.profilePhoto !== null && !state.photoShown && !state.photoAsked);
  const [busy, setBusy] = useState(false);
  if (!session || !waiting) return null;
  const yes = () => {
    setBusy(true);
    void showProfilePhoto(true)
      .then(() => {
        haptic.confirmed();
        useAppStore.setState({ photoAsked: true });
      })
      .catch(showFailure(i18n))
      .finally(() => setBusy(false));
  };
  return (
    <Panel>
      <View style={styles.row}>
        <Avatar personId={session.userId} name={session.displayName} size={48} />
        <Text style={styles.fill}>{i18n.t("people.photoOnlyMe")}</Text>
      </View>
      <View style={styles.row}>
        <Button label={i18n.t("people.photoShow")} variant="secondary" height={48} style={styles.fill} loading={busy} onPress={yes} />
        <Button label={i18n.t("people.photoNo")} variant="outline" height={48} style={styles.fill} disabled={busy} onPress={() => useAppStore.setState({ photoAsked: true })} />
      </View>
    </Panel>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  fill: { flex: 1 },
  choices: { gap: 8 },
});
