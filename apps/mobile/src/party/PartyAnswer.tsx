import { useT } from "@/i18n";
import { haptic } from "@/motion/haptics";
import { refreshLiveParty, respondToParty, type Party } from "@/server/crewData";
import { crewErrorMessage } from "@/crew/invite";
import { Segmented } from "@/ui/controls";
import { showToast } from "@/ui/Toast";

/** Going or not, in one tap, wherever a night I was asked to is shown. Nothing left to answer once I am there. */
export function PartyAnswer({ party, title }: { party: Party; title: string }) {
  const i18n = useT();
  if (party.live && party.myArrivedAt) return null;
  return (
    <Segmented<"going" | "declined" | "invited">
      accessibilityLabel={title}
      value={party.myResponse}
      items={[
        { value: "going", label: i18n.t("crew.going") },
        { value: "declined", label: i18n.t("crew.declined") },
      ]}
      onChange={(response) => {
        if (response === "invited") return;
        haptic.select();
        respondToParty(party.id, response)
          .then(() => refreshLiveParty(party.id).catch(() => undefined))
          .catch((error: unknown) => showToast({ tone: "danger", message: crewErrorMessage(error, i18n) }));
      }}
    />
  );
}
