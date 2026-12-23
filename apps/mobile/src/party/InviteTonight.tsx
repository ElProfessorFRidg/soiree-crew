import { StyleSheet, View } from "react-native";
import { useAppStore } from "@/state/store";
import { inviteTonight } from "@/crew/nights";
import { useT } from "@/i18n";
import { formatClock } from "@/i18n/format";
import { useCrewData, useLiveParty } from "@/server/crewData";
import { useTheme } from "@/theme";
import { Panel } from "@/ui/controls";
import { Icon } from "@/ui/Icon";
import { LiveDot } from "@/ui/LiveDot";
import { Text } from "@/ui/Text";
import { moodIcon } from "@/crew/moods";
import { PartyAnswer } from "./PartyAnswer";
import { WhoIsGoing } from "./WhoIsGoing";

/** O-40: tonight's party still waits for my answer. It is asked where I am, not only in the crew tab. */
export function InviteTonight({ now }: { now: number }) {
  const i18n = useT();
  const theme = useTheme();
  const hourCycle = useAppStore((state) => state.preferences.hourCycle);
  const party = inviteTonight(useCrewData((state) => state.parties), now);
  const busy = useLiveParty() !== null;
  if (!party || busy) return null;
  const title = party.name || i18n.t(`newParty.moods.${party.mood}`);
  return (
    <Panel>
      <View style={styles.row}>
        {party.live ? <LiveDot size={10} /> : <Icon name={moodIcon(party.mood)} color={theme.amberText} />}
        <Text variant="h3" style={styles.fill}>
          {title}
        </Text>
        {party.live ? null : <Text variant="small">{formatClock(party.startsAt, i18n.language, hourCycle)}</Text>}
      </View>
      <WhoIsGoing party={party} />
      <PartyAnswer party={party} title={title} />
    </Panel>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: "row", alignItems: "center", gap: 10 }, fill: { flex: 1 } });
