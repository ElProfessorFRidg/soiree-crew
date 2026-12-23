import { StyleSheet, View } from "react-native";
import { useCrewNames } from "@/crew/names";
import { people } from "@/crew/people";
import { useT } from "@/i18n";
import type { Party } from "@/server/crewData";
import { useSession } from "@/server/session";
import { Avatar } from "@/ui/Avatar";
import { Text } from "@/ui/Text";

const FACES = 5;

/** The others who said yes or, once it started, who are already there: what decides most people. Nobody yet, nothing said. */
export function WhoIsGoing({ party }: { party: Party }) {
  const i18n = useT();
  const nameOf = useCrewNames(party.crewId);
  const me = useSession((state) => state.session?.userId);
  const others = (party.going ?? []).filter((p) => p.id !== me);
  const there = party.live ? others.filter((p) => p.there) : [];
  const shown = there.length ? there : others;
  if (!shown.length) return null;
  const names = new Map(shown.map((p) => [p.id, p.name]));
  const who = people(shown.map((p) => p.id), (id) => nameOf(id, names.get(id)), i18n);
  return (
    <View style={styles.row}>
      <View style={styles.faces}>
        {shown.slice(0, FACES).map((p, index) => (
          <View key={p.id} style={index ? styles.over : undefined}>
            <Avatar personId={p.id} name={nameOf(p.id, p.name)} size={28} />
          </View>
        ))}
      </View>
      <Text variant="small" style={styles.fill}>
        {i18n.plural(there.length ? "crew.whoThere" : "crew.whoGoing", shown.length, { who })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  faces: { flexDirection: "row" },
  over: { marginLeft: -8 },
  fill: { flex: 1 },
});
