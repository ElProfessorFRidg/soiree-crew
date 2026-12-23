import { formatMoney, isSettled } from "@crew/money";
import type { Translator } from "@/i18n";
import type { PoolSummary } from "@/server/moneyData";

/** What leaving a crew costs, for its confirmation: the crew itself for its last member, and the accounts still open. */
export function leaveBody(members: number, pools: readonly PoolSummary[], i18n: Translator): string | undefined {
  const open = pools
    .filter((p) => !isSettled(p.myBalance, p.currency))
    .map((p) => i18n.t(p.myBalance < 0 ? "crew.leaveOwes" : "crew.leaveOwed", { amount: formatMoney(Math.abs(p.myBalance), p.currency, i18n.locale), pool: p.name }));
  const lines = members === 1 ? [i18n.t("crew.leaveLastBody"), ...open] : open;
  return lines.length ? lines.join("\n") : undefined;
}
