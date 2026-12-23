import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { partyWhen } from "@/crew/CrewPage";
import { crewErrorMessage } from "@/crew/invite";
import { moodIcon } from "@/crew/moods";
import { useT } from "@/i18n";
import { haptic } from "@/motion/haptics";
import { respondToParty, useCrewData, type Party } from "@/server/crewData";
import { showFailure } from "@/server/errors";
import { useSession } from "@/server/session";
import { bringCrew } from "@/server/socialData";
import { useAppStore } from "@/state/store";
import { useTheme } from "@/theme";
import { Chip, Panel, Segmented } from "@/ui/controls";
import { Icon } from "@/ui/Icon";
import { Text } from "@/ui/Text";
import { showToast } from "@/ui/Toast";
import { placeText } from "./PartyPlace";

/** O-36: a party someone asked me to, with the answer in one tap. */
export function InvitationCard({ party, crewName }: { party: Party; crewName: string }) {
  const me = useSession((state) => state.session?.userId);
  const i18n = useT();
  const theme = useTheme();
  const hourCycle = useAppStore((state) => state.preferences.hourCycle);
  const crews = useCrewData((state) => state.crews);
  const [bringing, setBringing] = useState<string | null>(null);
  // COM-05: someone met at a bar asked me, maybe with my crew: I pick which crew comes along.
  const mayBring = party.guest?.mayBringCrew === true && crews.length > 0;
  return (
    <Panel>
      <View style={styles.titleRow}>
        <Icon name={moodIcon(party.mood)} color={theme.amberText} />
        <Text variant="h3" style={styles.flex}>
          {party.name || i18n.t(`newParty.moods.${party.mood}`)}
        </Text>
      </View>
      <Text variant="small">
        {party.guest ? i18n.t("crew.guestInvite", { name: party.guest.invitedBy ?? "?" }) : crewName}, {partyWhen(party, i18n, hourCycle)}
        {party.place ? `, ${placeText(party.place, me, i18n)}` : null}
      </Text>
      <Segmented<"going" | "declined" | "invited">
        accessibilityLabel={party.name}
        value={party.myResponse}
        items={[
          { value: "going", label: i18n.t("crew.going") },
          { value: "declined", label: i18n.t("crew.declined") },
        ]}
        onChange={(response) => {
          if (response === "invited") return;
          haptic.select();
          respondToParty(party.id, response).catch((error: unknown) => showToast({ tone: "danger", message: crewErrorMessage(error, i18n) }));
        }}
      />
      {mayBring ? (
        <>
          <Text variant="small">{i18n.t("crew.bringCrewHint")}</Text>
          <View style={styles.wrap}>
            {crews.map((c) => (
              <Chip
                key={c.id}
                label={bringing === c.id ? i18n.t("crew.bringing") : c.name}
                icon="users"
                onPress={() => {
                  if (bringing) return;
                  setBringing(c.id);
                  bringCrew(party.id, c.id)
                    .then((count) => {
                      haptic.confirmed();
                      showToast({ message: i18n.plural("crew.broughtCrew", count) });
                    })
                    .catch(showFailure(i18n))
                    .finally(() => setBringing(null));
                }}
              />
            ))}
          </View>
        </>
      ) : null}
    </Panel>
  );
}

/** An invitation further away than this waits on the Crew tab. */
const TONIGHT_MS = 12 * 3_600_000;

/** The invitation for tonight, on the first screen: nobody has to know it waits on another tab. */
export function useTonightInvitation(): { party: Party; crewName: string } | null {
  const parties = useCrewData((state) => state.parties);
  const crews = useCrewData((state) => state.crews);
  const now = Date.now();
  const party = parties.find((p) => p.myResponse === "invited" && p.closedAt === null && p.endsAt > now && p.startsAt - now < TONIGHT_MS);
  if (!party) return null;
  return { party, crewName: crews.find((c) => c.id === party.crewId)?.name ?? "" };
}

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  flex: { flex: 1 },
});
