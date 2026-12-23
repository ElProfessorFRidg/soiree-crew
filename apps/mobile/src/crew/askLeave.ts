import type { Translator } from "@/i18n";
import { leaveCrew } from "@/server/crewData";
import { fetchPools } from "@/server/moneyData";
import { confirmAction } from "@/ui/confirm";
import { showToast } from "@/ui/Toast";
import { guarded } from "@/vault/vault";
import { crewErrorMessage } from "./invite";
import { leaveBody } from "./leave";

/** Asks before leaving a crew, with what is still owed there, from its page or from its chat. True once on the way out. */
export async function askLeaveCrew(crew: { id: string; name: string; members: number }, i18n: Translator, onReady?: () => void): Promise<boolean> {
  // Without the accounts the question is still asked: leaving needs the same network and says so.
  const pools = await fetchPools(crew.id).then((data) => data.pools).catch(() => []);
  onReady?.();
  const ok = await confirmAction({
    title: i18n.t("crew.leaveConfirm", { crew: crew.name }),
    body: leaveBody(crew.members, pools, i18n),
    confirmLabel: i18n.t("crew.leave"),
    cancelLabel: i18n.t("crew.leaveKeep"),
    destructive: crew.members === 1,
  });
  if (!ok) return false;
  const ran = guarded({ kind: "leaveCrew", crewId: crew.id, crewName: crew.name }, () =>
    void leaveCrew(crew.id).catch((error: unknown) => showToast({ tone: "danger", message: crewErrorMessage(error, i18n) })),
  );
  if (!ran) showToast({ message: i18n.t("vault.queued") });
  return true;
}
