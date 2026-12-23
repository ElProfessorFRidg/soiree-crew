import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Field } from "@/crew/Field";
import { useT } from "@/i18n";
import { formatDate } from "@/i18n/format";
import { haptic } from "@/motion/haptics";
import { addDays, atMinutes } from "@/party/times";
import { showFailure } from "@/server/errors";
import { addEvent, EVENT_KINDS, type EventKind } from "@/server/placeData";
import { newId, useAppStore } from "@/state/store";
import { Button } from "@/ui/Button";
import { Chip, Panel } from "@/ui/controls";
import { Text } from "@/ui/Text";

/** The days one can pick, tonight included. */
const DAYS = 8;
const STARTS_AT = 21 * 60;

/** COM-07: announce an evening at this place. Folded until someone wants it: most people come here to read. */
export function AddEventForm({ venueId, onAdded }: { venueId: string; onAdded: () => void }) {
  const i18n = useT();
  const boundary = useAppStore((state) => state.preferences.dayBoundaryHour);
  // After midnight, "tonight" is still the evening before.
  const [tonight] = useState(() => new Date(Date.now() - boundary * 3_600_000).setHours(0, 0, 0, 0));
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<EventKind>("dj");
  const [day, setDay] = useState(0);
  const [busy, setBusy] = useState(false);
  const dayLabel = (index: number) => (index === 0 ? i18n.t("place.tonight") : index === 1 ? i18n.t("place.tomorrow") : formatDate(addDays(tonight, index), i18n, { weekday: "short", day: "numeric" }));

  if (!open) return <Button label={i18n.t("place.newEvent")} icon="plus" variant="outline" height={48} onPress={() => setOpen(true)} />;
  return (
    <Panel>
      <Field label={i18n.t("place.newEvent")} placeholder={i18n.t("place.newEventPlaceholder")} value={title} onChangeText={setTitle} maxLength={60} autoFocus />
      <View style={styles.chips}>
        {EVENT_KINDS.map((k) => (
          <Chip key={k} label={i18n.t(`place.kinds.${k}`)} selected={k === kind} onPress={() => setKind(k)} />
        ))}
      </View>
      <Text variant="label">{i18n.t("place.eventDay")}</Text>
      <View style={styles.chips}>
        {Array.from({ length: DAYS }, (_, index) => (
          <Chip key={index} label={dayLabel(index)} selected={index === day} onPress={() => setDay(index)} />
        ))}
      </View>
      <Button
        label={i18n.t("place.addEvent")}
        variant="secondary"
        height={48}
        loading={busy}
        disabled={title.trim().length < 3}
        onPress={() => {
          setBusy(true);
          // An evening announced late has begun already: it starts now, not at an hour that is gone.
          const startsAt = Math.max(atMinutes(addDays(tonight, day), STARTS_AT), day === 0 ? Date.now() : 0);
          void addEvent(venueId, { id: newId(), title: title.trim(), kind, startsAt })
            .then(() => {
              haptic.confirmed();
              setTitle("");
              setOpen(false);
              onAdded();
            })
            .catch(showFailure(i18n))
            .finally(() => setBusy(false));
        }}
      />
    </Panel>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
