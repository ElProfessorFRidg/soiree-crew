import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Image, Modal, Pressable, StyleSheet, View } from "react-native";
import { radius } from "@crew/design-tokens";
import { useT } from "@/i18n";
import { haptic } from "@/motion/haptics";
import { addPhotos, deletePhoto, dropUpload, fetchAlbum, retryUpload, useUploads, type AlbumPhoto } from "@/photos/uploads";
import { useSession } from "@/server/session";
import { useTheme } from "@/theme";
import { Button, IconButton } from "@/ui/Button";
import { Tag } from "@/ui/controls";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { showToast } from "@/ui/Toast";
import { showFailure } from "@/server/errors";
import { confirmAction } from "@/ui/confirm";
import { EmptyState } from "@/ui/EmptyState";
import { showPermissionDenied } from "@/system/permissions";
import { ReportPanel } from "@/moderation/ReportPanel";
import { useContentLayout } from "@/ui/layout";

const GAP = 6;

/** N-21, O-84: the party's photos, private to the people who came. */
export default function AlbumScreen() {
  const { partyId } = useLocalSearchParams<{ partyId: string }>();
  const i18n = useT();
  const theme = useTheme();
  const layout = useContentLayout();
  const me = useSession((state) => state.session?.userId);
  const queue = useUploads((state) => state.queue);
  const pending = queue.filter((p) => p.partyId === partyId);
  const [photos, setPhotos] = useState<AlbumPhoto[]>([]);
  const [open, setOpen] = useState<AlbumPhoto | null>(null);
  const [loadError, setLoadError] = useState(false);
  const generation = useRef(0);
  const previousPending = useRef(pending.length);
  const available = Math.min(layout.width, 760) - layout.gutter * 2;
  const columns = available >= 620 ? 4 : 3;
  const tile = Math.floor((available - GAP * (columns - 1)) / columns);

  const load = useCallback(async () => {
    if (!partyId) return;
    const request = ++generation.current;
    try {
      const fresh = await fetchAlbum(partyId);
      if (generation.current === request) {
        setPhotos(fresh);
        setLoadError(false);
      }
    } catch {
      if (generation.current === request) setLoadError(true);
    }
  }, [partyId, me]);
  useEffect(() => {
    setPhotos([]);
    setOpen(null);
    setLoadError(false);
    void load();
    return () => { generation.current += 1; };
  }, [load]);
  // Avoid a duplicate initial request: reload only when an upload actually completes.
  useEffect(() => {
    if (previousPending.current > 0 && pending.length === 0) void load();
    previousPending.current = pending.length;
  }, [pending.length, load]);

  const add = (source: "camera" | "library") =>
    void addPhotos(partyId, source)
      .then((n) => {
        // ADP-06: picked, held on the phone until the morning asks again.
        if (n === -3) showToast({ message: i18n.t("vault.queued") });
        else if (n < 0) showPermissionDenied(i18n, i18n.t("album.denied"), n === -1);
        else if (n > 0) haptic.confirmed();
      })
      .catch(showFailure(i18n));

  return (
    <Screen back title={i18n.t("album.title")} withToasts>
      <Text variant="small">{i18n.t("album.private")}</Text>
      <View style={styles.actions}>
        <Button label={i18n.t("album.take")} icon="camera" height={56} style={styles.flex} onPress={() => add("camera")} />
        <Button label={i18n.t("album.pick")} icon="image" variant="secondary" height={56} style={styles.flex} onPress={() => add("library")} />
      </View>
      {photos.length >= 2 ? (
        <Button label={i18n.t("strip.open")} icon="x:film" variant="outline" height={48} onPress={() => router.push({ pathname: "/photo-strip", params: { partyId } })} />
      ) : null}
      {loadError ? (
        <View style={styles.recovery}>
          <Text color={theme.dangerText}>{i18n.t("crew.offline")}</Text>
          <Button label={i18n.t("common.retry")} variant="secondary" height={44} onPress={() => void load()} />
        </View>
      ) : null}
      {photos.length ? <Text variant="label">{i18n.plural("album.count", photos.length)}</Text> : null}
      {!loadError && !photos.length && !pending.length ? <EmptyState icon="camera" text={i18n.t("album.empty")} /> : null}

      <View style={styles.grid}>
        {pending.map((p) => (
          <View key={p.id} style={{ width: tile, height: tile }}>
            <Image source={{ uri: p.data ? `data:image/jpeg;base64,${p.data}` : p.uri }} style={[styles.image, styles.faded]} />
            <View style={styles.overlay}>
              {p.status === "held" ? (
                <Tag label={i18n.t("album.held")} tone="amber" />
              ) : p.status === "failed" ? (
                <>
                  <Tag label={i18n.t("album.failed")} tone="danger" />
                  <Button label={i18n.t("album.retry")} variant="secondary" height={32} onPress={() => retryUpload(p.id)} />
                  <Button label={i18n.t("album.remove")} variant="outline" height={32} onPress={() => dropUpload(p.id)} />
                </>
              ) : (
                <Tag label={i18n.t("album.sending")} />
              )}
            </View>
          </View>
        ))}
        {photos.map((p) => (
          <Pressable key={p.id} accessibilityRole="imagebutton" accessibilityLabel={i18n.t("album.by", { name: p.name })} onPress={() => setOpen(p)}>
            <Image source={{ uri: p.url }} style={[styles.image, { width: tile, height: tile, backgroundColor: theme.surfaceRaised }]} />
          </Pressable>
        ))}
      </View>

      <Modal visible={open !== null} transparent animationType="fade" onRequestClose={() => setOpen(null)}>
        <View style={[styles.viewer, { backgroundColor: theme.bg }]}>
          <View style={styles.viewerTop}>
            <IconButton icon="x" accessibilityLabel={i18n.t("album.close")} onPress={() => setOpen(null)} />
            {open ? <Text variant="small">{i18n.t("album.by", { name: open.userId === me ? i18n.t("common.you") : open.name })}</Text> : null}
          </View>
          {open ? <Image source={{ uri: open.url }} resizeMode="contain" style={styles.full} /> : null}
          {open && open.userId === me ? (
            <Button
              label={i18n.t("album.delete")}
              icon="trash"
              variant="outline"
              height={48}
              onPress={() =>
                void confirmAction({ title: i18n.t("album.deleteConfirm"), confirmLabel: i18n.t("album.delete"), cancelLabel: i18n.t("album.keep") }).then((ok) => {
                  if (!ok) return;
                  void deletePhoto(open.id)
                    .then(() => {
                      setOpen(null);
                      load();
                    })
                    .catch(showFailure(i18n));
                })
              }
            />
          ) : null}
          {/* COM-08, O-77: someone else's photo goes to the crew's admins. */}
          {open && open.userId !== me ? <ReportPanel targetKind="photo" targetId={open.id} /> : null}
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  recovery: { gap: 8 },
  actions: { flexDirection: "row", gap: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
  image: { width: "100%", height: "100%", borderRadius: radius.tile },
  faded: { opacity: 0.5 },
  overlay: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", gap: 4, padding: 4 },
  viewer: { flex: 1, padding: 16, paddingTop: 56, gap: 12 },
  viewerTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  full: { flex: 1, width: "100%" },
});
