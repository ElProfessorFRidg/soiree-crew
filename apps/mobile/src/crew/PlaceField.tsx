import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { useT } from "@/i18n";
import { refreshVenues, useVenueData } from "@/server/venueData";
import { Chip } from "@/ui/controls";
import { Field } from "./Field";

const OFFERED = 4;

/**
 * Where a night takes place, in free words. The crew's own places are one tap away, so nobody types a
 * name the app already has. `assumed` is what is kept when the field stays empty, shown in grey.
 */
export function PlaceField({ crewId, value, assumed, onChange }: { crewId: string; value: string; assumed?: string | undefined; onChange: (place: string) => void }) {
  const i18n = useT();
  const known = useVenueData((state) => state.byCrew[crewId]?.venues);
  useEffect(() => {
    if (crewId && !useVenueData.getState().byCrew[crewId]) void refreshVenues(crewId).catch(() => undefined);
  }, [crewId]);
  const typed = value.trim();
  // While typing, the places that match; before and after, the first ones of the list.
  const names = [...new Set((known ?? []).map((v) => v.name))].filter((name) => name !== (typed || assumed));
  const matching = typed ? names.filter((name) => name.toLocaleLowerCase().includes(typed.toLocaleLowerCase())) : [];
  const offered = (matching.length ? matching : names).slice(0, OFFERED);
  return (
    <>
      <Field label={i18n.t("polls.place")} placeholder={assumed} value={value} onChangeText={onChange} maxLength={80} returnKeyType="done" />
      {offered.length ? (
        <View style={styles.chips}>
          {offered.map((name) => (
            <Chip key={name} label={name} onPress={() => onChange(name)} />
          ))}
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
