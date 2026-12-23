import { StyleSheet, View } from "react-native";
import { useT } from "@/i18n";
import { haptic } from "@/motion/haptics";
import { refreshLiveParty, respondToParty, type Party } from "@/server/crewData";
import { crewErrorMessage } from "@/crew/invite";
import { declineKey } from "@/crew/nights";
import { Button } from "@/ui/Button";
import { Segmented } from "@/ui/controls";
import { showToast } from "@/ui/Toast";

/** Going or not, in one tap, wherever a night I was asked to is shown. Nothing left to answer once I am there. */
export function PartyAnswer({ party, title }: { party: Party; title: string }) {
  const i18n = useT();
  if (party.live && party.myArrivedAt) return null;
  const no = i18n.t(declineKey(party, Date.now()));
  const answer = (response: "going" | "declined", pressed = false) => {
    if (pressed) haptic.select();
    respondToParty(party.id, response)
      .then(() => refreshLiveParty(party.id).catch(() => undefined))
      .catch((error: unknown) => showToast({ tone: "danger", message: crewErrorMessage(error, i18n) }));
  };
  // A question first, then a setting: buttons until it is answered.
  if (party.myResponse === "invited")
    return (
      <View style={styles.row}>
        <Button label={i18n.t("crew.going")} height={52} style={styles.fill} onPress={() => answer("going", true)} />
        <Button label={no} variant="outline" height={52} style={styles.fill} onPress={() => answer("declined", true)} />
      </View>
    );
  return (
    <Segmented<"going" | "declined">
      accessibilityLabel={title}
      value={party.myResponse}
      items={[
        { value: "going", label: i18n.t("crew.going") },
        { value: "declined", label: no },
      ]}
      onChange={(response) => answer(response)}
    />
  );
}

const styles = StyleSheet.create({ row: { flexDirection: "row", gap: 10 }, fill: { flex: 1 } });
