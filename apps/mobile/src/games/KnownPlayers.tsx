import { StyleSheet, View } from "react-native";
import { useCrewNames } from "@/crew/names";
import { haptic } from "@/motion/haptics";
import { useCrewData } from "@/server/crewData";
import { Chip } from "@/ui/controls";
import { Text } from "@/ui/Text";
import { useGameT } from "./i18n";
import { addTablePlayer, useGamesStore } from "./store";

/** Everyone this phone knows who is not at the table yet, one tap each: last guests first, then my crews. */
export function KnownPlayers() {
  const g = useGameT();
  const table = useGamesStore((s) => s.table);
  const guests = useGamesStore((s) => s.guests);
  const crews = useCrewData((s) => s.crews);
  const nameOf = useCrewNames();
  const members = crews.flatMap((crew) => crew.members).filter((m, i, all) => all.findIndex((x) => x.id === m.id) === i);
  const missing = members.filter((m) => !table.some((p) => p.crewMemberId === m.id));
  const add = (name: string, memberId?: string) => {
    if (addTablePlayer(name, memberId)) haptic.select();
  };
  return (
    <>
      {guests.length ? (
        <>
          <Text variant="label">{g.t("setup.lastGuests")}</Text>
          <View style={styles.chips}>
            {guests.map((guest) => (
              <Chip key={guest} label={guest} icon="plus" onPress={() => add(guest)} />
            ))}
          </View>
        </>
      ) : null}
      {missing.length ? (
        <>
          <Text variant="label">{g.t("setup.fromCrew")}</Text>
          <View style={styles.chips}>
            {missing.map((m) => (
              <Chip key={m.id} label={nameOf(m.id, m.displayName)} icon="plus" onPress={() => add(nameOf(m.id, m.displayName), m.id)} />
            ))}
          </View>
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
