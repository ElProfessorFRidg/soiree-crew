import type { Translator } from "@/i18n";
import { liveRoute } from "@/party/rules";
import type { Joined } from "@/server/crewData";
import { showToast } from "@/ui/Toast";

type Go = (to: "/(tabs)/crew" | ReturnType<typeof liveRoute>) => void;

/** A code opens a crew or tonight's party: the person lands on what they joined. */
export function showJoined(joined: Joined, i18n: Translator, go: Go): void {
  // The party opens: that says it.
  if (!joined.partyId) showToast({ message: i18n.t("join.joined") });
  go(joined.partyId ? liveRoute(joined.partyId) : "/(tabs)/crew");
}
