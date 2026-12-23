import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { formatMoney } from "@crew/money";
import { useCrewNames } from "@/crew/names";
import { drinkLabel } from "@/drinks/display";
import { presetFromEntry } from "@/drinks/presets";
import { useT } from "@/i18n";
import { haptic } from "@/motion/haptics";
import { pull } from "@/server/connection";
import { useCrewData } from "@/server/crewData";
import { showFailure } from "@/server/errors";
import { fetchRounds, replyToRound, type RoundsState } from "@/server/moneyData";
import { useSession } from "@/server/session";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/controls";
import { Screen } from "@/ui/Screen";
import { SkeletonRows } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { showToast } from "@/ui/Toast";

/** N-18: the round a notification is about: who paid, what it did to my night, and my answer. */
export function RoundReply({ partyId, roundId }: { partyId: string; roundId: string }) {
  const i18n = useT();
  const me = useSession((state) => state.session?.userId);
  const crewName = useCrewNames(useCrewData((state) => state.parties.find((p) => p.id === partyId)?.crewId));
  const [state, setState] = useState<RoundsState | null>(null);
  const [failed, setFailed] = useState(false);
  const [sending, setSending] = useState<"ok" | "notMe" | null>(null);

  const load = useCallback(() => {
    setFailed(false);
    void fetchRounds(partyId)
      .then(setState)
      .catch(() => setFailed(true));
  }, [partyId]);
  useEffect(load, [load]);

  const round = state?.rounds.find((r) => r.id === roundId);
  const mine = !!me && !!round?.memberIds.includes(me);
  const paid = round?.payerId === me;
  const answered = !!me && !!round?.confirmedIds?.includes(me);
  const payer = round ? crewName(round.payerId, state?.present.find((p) => p.userId === round.payerId)?.name) : "";
  const money = (amount: number) => formatMoney(amount, round?.currency ?? "EUR", i18n.locale);

  const answer = (reply: "ok" | "notMe") => {
    setSending(reply);
    void replyToRound(partyId, roundId, reply)
      .then(() => {
        haptic.confirmed();
        if (reply === "notMe") {
          // The drink is gone from my night on the server: my estimate follows.
          void pull().catch(() => undefined);
          showToast({ tone: "info", message: i18n.t("money.roundReply.removed") });
        }
        if (router.canGoBack()) router.back();
        else router.replace("/(tabs)");
      })
      .catch((error: unknown) => {
        setSending(null);
        showFailure(i18n)(error);
        load();
      });
  };

  return (
    <Screen
      back
      title={i18n.t("money.round")}
      withToasts
      footer={
        mine || paid ? (
          <>
            {answered ? null : (
              <Button label={i18n.t("notify.actions.roundOk")} height={60} loading={sending === "ok"} disabled={sending === "notMe"} onPress={() => answer("ok")} />
            )}
            {mine ? (
              <Button label={i18n.t("notify.actions.roundNot")} variant="outline" height={52} loading={sending === "notMe"} disabled={sending === "ok"} onPress={() => answer("notMe")} />
            ) : null}
          </>
        ) : undefined
      }
    >
      {failed && !state ? (
        <Panel>
          <Text>{i18n.t("crew.offline")}</Text>
          <Button label={i18n.t("common.retry")} variant="secondary" height={44} onPress={load} />
        </Panel>
      ) : !state ? (
        <SkeletonRows />
      ) : !round || (!mine && !paid) ? (
        <Text>{i18n.t("money.roundReply.gone")}</Text>
      ) : (
        <Panel>
          <Text variant="h3">
            {round.amount > 0
              ? paid
                ? i18n.t("money.roundReply.youPaid", { amount: money(round.amount) })
                : i18n.t("money.roundReply.paid", { name: payer, amount: money(round.amount) })
              : paid
                ? i18n.t("money.youPaid")
                : i18n.t("money.paidBy", { name: payer })}
          </Text>
          {round.share ? <Text>{i18n.t("money.roundReply.share", { amount: money(round.share) })}</Text> : null}
          {round.drink ? (
            <Text>{i18n.t("money.roundReply.forYou", { drink: drinkLabel(presetFromEntry({ ...round.drink, name: round.drink.name ?? undefined }), i18n) })}</Text>
          ) : null}
        </Panel>
      )}
    </Screen>
  );
}
