import { router } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Field } from "@/crew/Field";
import { useT } from "@/i18n";
import { haptic } from "@/motion/haptics";
import { keepGroup, refreshLiveParty, useCrewData } from "@/server/crewData";
import { showFailure } from "@/server/errors";
import { useSession } from "@/server/session";
import { answerCrewOffer, type CrewOffer } from "@/server/socialData";
import { peopleText } from "./sosReach";
import { Button } from "@/ui/Button";
import { confirmAction } from "@/ui/confirm";
import { useTheme } from "@/theme";
import { Panel, Row } from "@/ui/controls";
import { Icon } from "@/ui/Icon";
import { Text } from "@/ui/Text";
import { showToast } from "@/ui/Toast";

/** After a night without a crew, for the person who launched it, when somebody else was there. */
export function useCanKeep(partyId: string | undefined): boolean {
  const me = useSession((state) => state.session?.userId);
  const party = useCrewData((state) => state.parties.find((p) => p.id === partyId));
  const live = useCrewData((state) => (partyId ? state.live[partyId] : undefined));
  const over = party ? party.closedAt !== null || party.endsAt < Date.now() : false;
  const mine = party?.withoutCrew === true && party.createdBy === me && over;
  // The morning screen opens without the party's people: they decide whether there is a group to keep.
  useEffect(() => {
    if (mine && partyId && !live) void refreshLiveParty(partyId).catch(() => undefined);
  }, [mine, partyId, live]);
  return mine && (live?.members ?? []).some((m) => m.userId !== me && m.response === "going");
}

/** The people of that night become a crew, once each of them agrees. Never a reminder: it waits here, and goes once done. */
export function KeepGroup({ partyId }: { partyId: string }) {
  const i18n = useT();
  // Named after its people: one tap keeps the group, and two kept Saturdays do not look the same.
  const [name, setName] = useState(() => {
    const me = useSession.getState().session?.userId;
    const there = (useCrewData.getState().live[partyId]?.members ?? []).filter((m) => m.response === "going");
    return peopleText([...there.filter((m) => m.userId === me), ...there.filter((m) => m.userId !== me)].map((m) => m.displayName), i18n).slice(0, 40).trim();
  });
  const [busy, setBusy] = useState(false);
  const keep = () => {
    setBusy(true);
    keepGroup(partyId, name.trim())
      .then(({ asked }) => {
        haptic.confirmed();
        showToast({ message: i18n.plural("keepGroup.done", asked) });
        router.replace("/(tabs)/crew");
      })
      .catch(showFailure(i18n))
      .finally(() => setBusy(false));
  };
  return (
    <Panel>
      <Text variant="h3">{i18n.t("keepGroup.title")}</Text>
      <Text variant="small">{i18n.t("keepGroup.body")}</Text>
      <Field label={i18n.t("crew.crewName")} value={name} onChangeText={setName} maxLength={40} returnKeyType="done" onSubmitEditing={() => (name.trim() ? keep() : undefined)} />
      <Button label={i18n.t("keepGroup.keep")} icon="users" variant="secondary" height={48} disabled={!name.trim()} loading={busy} onPress={keep} />
    </Panel>
  );
}

/** On the first screen: that a group waits for my answer, which is given in the Crew tab, away from the doors of tonight. */
export function CrewOfferRow({ offer }: { offer: CrewOffer }) {
  const i18n = useT();
  const theme = useTheme();
  return (
    <Panel>
      <Row
        title={offer.name}
        subtitle={offer.from ? i18n.t("keepGroup.waiting", { name: offer.from }) : i18n.t("keepGroup.waitingPlain")}
        leading={<Icon name="users" color={theme.textMuted} />}
        trailing={<Icon name="chev" color={theme.textMuted} />}
        onPress={() => router.push("/(tabs)/crew")}
        last
      />
    </Panel>
  );
}

/** Someone kept the group of a night I was at: I am in it only if I say yes. */
export function CrewOfferCard({ offer }: { offer: CrewOffer }) {
  const i18n = useT();
  const [busy, setBusy] = useState<"yes" | "no" | null>(null);
  const answer = async (accept: boolean) => {
    // A no is final, for me and for whoever asked.
    if (!accept && !(await confirmAction({ title: i18n.t("keepGroup.refuseConfirm", { name: offer.name }), confirmLabel: i18n.t("crew.refuse"), cancelLabel: i18n.t("permissions.notNow") }))) return;
    setBusy(accept ? "yes" : "no");
    answerCrewOffer(offer.crewId, accept)
      .then(() => {
        if (!accept) return haptic.select();
        haptic.confirmed();
        showToast({ message: i18n.t("arrival.joined", { crew: offer.name }) });
      })
      .catch(showFailure(i18n))
      .finally(() => setBusy(null));
  };
  return (
    <Panel>
      <Text variant="h3">{offer.name}</Text>
      <Text variant="small">{offer.from ? i18n.t("keepGroup.offer", { name: offer.from }) : i18n.t("keepGroup.offerPlain")}</Text>
      <View style={styles.actions}>
        <Button label={i18n.t("crew.refuse")} variant="outline" height={48} style={styles.flex} disabled={busy !== null} loading={busy === "no"} onPress={() => void answer(false)} />
        <Button label={i18n.t("crew.join")} height={48} style={styles.flex} disabled={busy !== null} loading={busy === "yes"} onPress={() => void answer(true)} />
      </View>
    </Panel>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", gap: 10 },
  flex: { flex: 1 },
});
