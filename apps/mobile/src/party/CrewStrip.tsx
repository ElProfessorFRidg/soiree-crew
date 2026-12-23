import { router } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import { breathRatio, countryRules, formatBacValue } from "@crew/units";
import { space } from "@crew/design-tokens";
import { useT } from "@/i18n";
import { formatDuration } from "@/i18n/format";
import { useCrewNames } from "@/crew/names";
import { useLiveParty } from "@/server/crewData";
import { usePendingInvite } from "@/server/pendingInvite";
import { useInvitations } from "@/server/socialData";
import { useSession } from "@/server/session";
import { useAppStore } from "@/state/store";
import { Avatar } from "@/ui/Avatar";
import { Tag } from "@/ui/controls";
import { Icon } from "@/ui/Icon";
import { ScalePressable } from "@/ui/Pressable";
import { useTheme } from "@/theme";
import { CrewOfferRow } from "./KeepGroup";
import { Text } from "@/ui/Text";
import { Button } from "@/ui/Button";
import { useTonightInvitation, InvitationCard } from "./Invitation";
import { liveRoute, silenceMs } from "./rules";

/** No party yet: what waits for an answer, else the two ways into a night, starting it or joining it. */
function BeforeParty({ height = 52 }: { height?: number }) {
  const i18n = useT();
  const invited = useTonightInvitation();
  const offer = useInvitations((state) => state.crewOffers?.[0]);
  // A link opened before there was an account: joining is what they came for.
  const waiting = usePendingInvite((state) => state.invite) !== null;
  if (invited) return <InvitationCard party={invited.party} crewName={invited.crewName} secondary />;
  return (
    <>
      {offer ? <CrewOfferRow offer={offer} /> : null}
      <View style={styles.doors}>
        <Button label={i18n.t("party.startTogether")} icon="users" variant="secondary" height={height} style={styles.door} onPress={() => router.push("/new-party")} />
        <Button label={i18n.t("arrival.codeCta")} icon="qr" variant={waiting ? "primary" : "outline"} height={height} style={styles.door} onPress={() => router.push("/join")} />
      </View>
    </>
  );
}

/** At a party without a crew that nobody joined yet: showing its code is the next thing to do. */
export function useAloneAtParty(): boolean {
  const current = useLiveParty();
  const me = useSession((state) => state.session?.userId);
  return current?.party.withoutCrew === true && !current.live?.members.some((m) => m.userId !== me && m.response === "going");
}

const showCode = (id: string) => router.push({ pathname: "/live", params: { id, code: "1" } });

/** Levels where the screen holds only big buttons: start or join a night, or let someone scan mine. */
export function PartyDoor() {
  const i18n = useT();
  const current = useLiveParty();
  if (!current) return <BeforeParty height={64} />;
  return current.party.withoutCrew ? <Button label={i18n.t("partyCode.open")} icon="qr" variant="secondary" height={64} onPress={() => showCode(current.party.id)} /> : null;
}

/** HUB-01 "the crew live": avatar, BAC and one status tag per member, tap for the full dashboard. Before a party, the invitation for tonight. */
export function CrewStrip({ big }: { big?: boolean }) {
  const i18n = useT();
  const current = useLiveParty();
  const me = useSession((state) => state.session?.userId);
  const preferences = useAppStore((state) => state.preferences);
  const nameOf = useCrewNames(current?.party.crewId);
  const theme = useTheme();
  if (!current) return <BeforeParty height={big ? 64 : 52} />;
  if (!current.live) return null;
  const rules = countryRules(preferences.legalCountry);
  const others = current.live.members.filter((m) => m.userId !== me && m.response === "going");
  // Alone at a party nobody belongs to yet: the code others scan is one tap away.
  if (!others.length)
    return current.party.withoutCrew ? <Button label={i18n.t("partyCode.open")} icon="qr" variant="secondary" height={big ? 64 : 52} onPress={() => showCode(current.party.id)} /> : null;
  const size = big ? 52 : 38;

  return (
    <View style={styles.block}>
      <Text variant="label" style={big ? { fontSize: 15 } : undefined}>
        {i18n.t(current.party.withoutCrew ? "live.peopleTonight" : "live.crewTonight")}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} style={styles.scroller}>
        {/* People keep arriving: the code stays one tap away. */}
        {current.party.withoutCrew ? (
          <ScalePressable accessibilityRole="button" accessibilityLabel={i18n.t("partyCode.open")} onPress={() => showCode(current.party.id)} style={[styles.cell, { width: big ? 72 : 66 }]}>
            <View style={[styles.invite, { width: size, height: size, borderRadius: size / 2, backgroundColor: theme.surfaceRaised }]}>
              <Icon name="qr" size={size / 2} color={theme.text} />
            </View>
            <Text variant="h3" align="center" style={{ fontSize: 13 }} numberOfLines={2}>
              {i18n.t("partyCode.open")}
            </Text>
          </ScalePressable>
        ) : null}
        {others.map((member) => {
          const tag = member.homeSafeAt
            ? { label: i18n.t("live.homeSafe"), tone: "ok" as const }
            : member.batteryLow
              ? { label: i18n.t("live.battery"), tone: "danger" as const }
              : member.designatedDriver
                ? { label: i18n.t("live.driver"), tone: "water" as const }
                : member.quiet
                  ? { label: i18n.t("live.quiet", { duration: formatDuration(silenceMs(member, Date.now()), i18n.language) }), tone: "amber" as const }
                  : null;
          return (
            <ScalePressable
              key={member.userId}
              accessibilityLabel={nameOf(member.userId, member.displayName)}
              onPress={() => router.push(liveRoute(current.party.id))}
              style={[styles.cell, { minWidth: big ? 72 : 66 }]}
            >
              <Avatar personId={member.userId} name={nameOf(member.userId, member.displayName)} size={size} faded={member.homeSafeAt !== null} />
              <Text variant="h3" style={{ fontSize: 13 }} numberOfLines={2}>
                {nameOf(member.userId, member.displayName)}
              </Text>
              {!big && member.bac !== null ? (
                <Text variant="small" style={{ fontSize: 12 }}>
                  {formatBacValue(member.bac, preferences.bacUnit, breathRatio(rules), i18n.locale)}
                </Text>
              ) : null}
              {tag && !big ? <Tag label={tag.label} tone={tag.tone} /> : null}
              {/* HUB-01: where each one is right now. */}
              {member.venue && !member.homeSafeAt ? (
                <Text variant="tab" align="center" style={styles.venue}>
                  {member.venue.name}
                </Text>
              ) : null}
            </ScalePressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 8 },
  scroller: { marginHorizontal: -space.screenX },
  row: { gap: 12, paddingHorizontal: space.screenX },
  cell: { alignItems: "center", gap: 4 },
  venue: { maxWidth: 96 },
  invite: { alignItems: "center", justifyContent: "center" },
  // Side by side, one under the other where a language or a small phone needs it.
  doors: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  door: { flexGrow: 1, paddingHorizontal: 12 },
});
