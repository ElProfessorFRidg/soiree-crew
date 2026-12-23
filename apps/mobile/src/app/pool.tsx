import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Share, StyleSheet, View } from "react-native";
import { formatMoney } from "@crew/money";
import { Field } from "@/crew/Field";
import { useT } from "@/i18n";
import { useCrewNames } from "@/crew/names";
import { haptic } from "@/motion/haptics";
import {
  deleteExpense,
  deleteRepayment,
  fetchPool,
  recordRepayment,
  savePaymentDetails,
  type PoolDetail,
  type PoolExpense,
} from "@/server/moneyData";
import { ApiError } from "@/server/api";
import { onLiveHint } from "@/server/liveHints";
import { useSession } from "@/server/session";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { Panel, Row } from "@/ui/controls";
import { Screen } from "@/ui/Screen";
import { Sheet } from "@/ui/Sheet";
import { Text } from "@/ui/Text";
import { showToast } from "@/ui/Toast";
import { Loading, useLoading } from "@/ui/Loading";
import { showFailure } from "@/server/errors";
import { confirmAction } from "@/ui/confirm";
import { Copyable } from "@/ui/Copyable";
import { PoolMembers } from "@/money/PoolMembers";
import { canDeleteExpense, countedShares } from "@/money/pools";
import { ReceiptThumb } from "@/money/ReceiptViewer";
import { RepaymentIds, transferKey } from "@/money/repaymentIds";
import { newId } from "@/state/store";

export default function PoolScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const i18n = useT();
  const me = useSession((state) => state.session?.userId);
  const [detail, setDetail] = useState<PoolDetail | null>(null);
  const crewName = useCrewNames();
  const [iban, setIban] = useState<string | null>(null);

  const [paying, setPaying] = useState<string | null>(null);
  const [opened, setOpened] = useState<PoolExpense | null>(null);
  const repaymentIds = useRef(new RepaymentIds(newId));

  const reload = useCallback(async () => {
    const next = await fetchPool(id);
    repaymentIds.current.keep(next.settlement.flatMap((s) => s.transfers.map((t) => transferKey(s.currency, t))));
    setDetail(next);
  }, [id]);
  const { problem, follow } = useLoading();
  const load = useCallback(() => {
    void follow(reload());
  }, [reload, follow]);
  useFocusEffect(load);
  // The other person marks it paid on their phone: the button goes away on mine.
  useEffect(() => onLiveHint((hint) => {
    if (hint === "crew.changed") void reload().catch(() => undefined);
  }), [reload]);

  if (!detail)
    return (
      <Screen back title={i18n.t("money.title")} withToasts>
        <Loading problem={problem} onRetry={load} />
      </Screen>
    );

  const nameOf = (userId: string) =>
    userId === me
      ? i18n.t("common.you")
      : crewName(userId, detail.members.find((m) => m.userId === userId)?.name);
  const money = (amount: number, currency: string) =>
    formatMoney(amount, currency, i18n.locale);
  const mine = detail.members.find((m) => m.userId === me);
  const personName = (userId: string) => crewName(userId, detail.members.find((m) => m.userId === userId)?.name);
  const both = (expense: PoolExpense) =>
    expense.poolAmount != null && expense.currency !== detail.pool.currency
      ? i18n.t("money.bothAmounts", { amount: money(expense.amount, expense.currency), converted: money(expense.poolAmount, detail.pool.currency) })
      : money(expense.amount, expense.currency);
  const counted = opened ? countedShares(opened, detail.pool.currency) : null;
  const repaidLine = (r: PoolDetail["repayments"][number]) => {
    const params = { from: nameOf(r.fromId), to: nameOf(r.toId), amount: money(r.amount, r.currency) };
    return r.fromId === me ? i18n.t("money.youRepaid", params) : r.toId === me ? i18n.t("money.repaidYou", params) : i18n.t("money.repaid", params);
  };
  const undoRepayment = (repaymentId: string) =>
    void deleteRepayment(detail.pool.id, repaymentId)
      .catch(showFailure(i18n))
      .finally(load);
  const askDelete = (expense: PoolExpense) => {
    // The confirmation is a modal too: iOS shows only one at a time.
    setOpened(null);
    void confirmAction({
      title: i18n.t("money.deleteConfirm", { name: expense.description }),
      confirmLabel: i18n.t("money.deleteExpense"),
      cancelLabel: i18n.t("money.keep"),
    }).then((ok) => {
      if (ok) void deleteExpense(detail.pool.id, expense.id).then(load).catch(showFailure(i18n));
    });
  };
  const ibanValue = iban ?? mine?.payment?.iban ?? "";

  return (
    <Screen back title={detail.pool.name} withToasts>
      <PoolMembers
        detail={detail}
        nameOf={(userId, fallback) => (userId === me ? i18n.t("common.you") : crewName(userId, fallback))}
        onAdded={load}
      />

      <Text variant="label">
        {detail.settlement.some((s) => s.transfers.length)
          ? i18n.plural(
              "money.transfersCount",
              detail.settlement.reduce((n, s) => n + s.transfers.length, 0),
            )
          : i18n.t("money.transfers")}
      </Text>
      {detail.settlement.every((s) => s.transfers.length === 0) ? (
        <Text>{i18n.t("money.nothingToSettle")}</Text>
      ) : null}
      {detail.settlement.flatMap((s) =>
        s.transfers.map((t) => {
          const payee = detail.members.find((m) => m.userId === t.toId);
          const involved = t.fromId === me || t.toId === me;
          const key = transferKey(s.currency, t);
          const other = t.fromId === me ? t.toId : t.fromId;
          return (
            <Panel key={key}>
              <View style={styles.transfer}>
                <Avatar
                  personId={other}
                  name={personName(other)}
                  size={34}
                />
                <Text variant="h3" style={styles.flex}>
                  {t.fromId === me
                    ? i18n.t("money.youPay", {
                        to: nameOf(t.toId),
                        amount: money(t.amount, s.currency),
                      })
                    : t.toId === me
                      ? i18n.t("money.paysYou", {
                          from: nameOf(t.fromId),
                          amount: money(t.amount, s.currency),
                        })
                      : i18n.t("money.pays", {
                          from: nameOf(t.fromId),
                          to: nameOf(t.toId),
                          amount: money(t.amount, s.currency),
                        })}
                </Text>
              </View>
              {payee?.payment?.iban && t.fromId === me ? (
                // QOL-19: long press copies with an inline "Copied"; a Copy button at levels 2 and 3.
                <Copyable value={payee.payment.iban} label={i18n.t("money.iban")} showHint />
              ) : null}
              {payee?.payment?.link && t.fromId === me ? (
                <Button
                  label={i18n.t("money.payLink")}
                  icon="euro"
                  variant="secondary"
                  height={44}
                  onPress={() => void Linking.openURL(payee.payment!.link!)}
                />
              ) : null}
              {t.toId === me ? (
                <Button
                  label={i18n.t("money.nudge")}
                  variant="outline"
                  height={44}
                  onPress={() =>
                    void Share.share({
                      message: i18n.t("money.nudgeText", {
                        name: nameOf(t.fromId),
                        pool: detail.pool.name,
                        amount: money(t.amount, s.currency),
                      }),
                    }).catch(() => undefined)
                  }
                />
              ) : null}
              {involved ? (
                <Button
                  label={i18n.t("money.markPaid")}
                  variant="secondary"
                  height={44}
                  loading={paying === key}
                  disabled={paying !== null && paying !== key}
                  onPress={() => {
                    setPaying(key);
                    const repaymentId = repaymentIds.current.of(key);
                    void recordRepayment(detail.pool.id, {
                      id: repaymentId,
                      fromId: t.fromId,
                      toId: t.toId,
                      amount: t.amount,
                      currency: s.currency,
                    })
                      .then(() => {
                        haptic.confirmed();
                        showToast({
                          tone: "info",
                          message: i18n.t("money.paid"),
                          action: { label: i18n.t("common.undo"), onPress: () => undoRepayment(repaymentId) },
                        });
                        // Busy until the transfer is gone from the screen.
                        return reload().catch(() => undefined);
                      })
                      .catch((error: unknown) => {
                        showFailure(i18n)(error);
                        // Marked on another phone, or the accounts moved: show them as they are now.
                        if (error instanceof ApiError && error.failure.kind === "http" && error.failure.status === 409) return reload().catch(() => undefined);
                      })
                      .finally(() => setPaying(null));
                  }}
                />
              ) : null}
            </Panel>
          );
        }),
      )}

      {mine?.left ? null : (
        <Button
          label={i18n.t("money.newExpense")}
          icon="plus"
          height={56}
          onPress={() =>
            router.push({
              pathname: "/new-expense",
              params: { poolId: detail.pool.id },
            })
          }
        />
      )}

      <Text variant="label">{i18n.t("money.expenses")}</Text>
      <View>
        {detail.expenses.map((expense, index) => (
          <Row
            key={expense.id}
            // N-19: paid in another currency, both amounts show; balances use the pool's.
            title={`${expense.description} · ${both(expense)}`}
            subtitle={[
              expense.payerId === me
                ? i18n.t("money.youPaid")
                : i18n.t("money.paidBy", { name: nameOf(expense.payerId) }),
              expense.venue?.name,
              expense.party && expense.party.id !== detail.pool.partyId
                ? expense.party.kind === "trip"
                  ? i18n.t("money.tripName", { name: expense.party.name })
                  : expense.party.name
                : null,
            ]
              .filter(Boolean)
              .join(", ")}
            trailing={expense.receiptUrl ? <ReceiptThumb url={expense.receiptUrl} title={expense.description} /> : undefined}
            leading={
              <Avatar
                personId={expense.payerId}
                name={personName(expense.payerId)}
                size={34}
              />
            }
            onPress={() => setOpened(expense)}
            last={index === detail.expenses.length - 1}
          />
        ))}
      </View>

      {detail.repayments.length ? (
        <>
          <Text variant="label">{i18n.t("money.repayments")}</Text>
          <View>
            {detail.repayments.map((r, index) => (
              <Row
                key={r.id}
                title={repaidLine(r)}
                {...(r.fromId === me || r.toId === me
                  ? {
                      onPress: () =>
                        void confirmAction({
                          title: repaidLine(r),
                          confirmLabel: i18n.t("money.undoRepaid"),
                          cancelLabel: i18n.t("money.keep"),
                        }).then((ok) => {
                          if (ok) undoRepayment(r.id);
                        }),
                    }
                  : {})}
                last={index === detail.repayments.length - 1}
              />
            ))}
          </View>
        </>
      ) : null}

      <Sheet visible={!!opened} title={opened?.description ?? ""} onClose={() => setOpened(null)}>
        {opened && counted ? (
          <>
            <Text variant="h3">{both(opened)}</Text>
            <Text>{opened.payerId === me ? i18n.t("money.youPaid") : i18n.t("money.paidBy", { name: nameOf(opened.payerId) })}</Text>
            <Text variant="label">{i18n.plural("money.splitBetween", Object.keys(counted.shares).length)}</Text>
            <View>
              {Object.entries(counted.shares).map(([userId, share], index, all) => (
                <Row
                  key={userId}
                  title={nameOf(userId)}
                  leading={<Avatar personId={userId} name={personName(userId)} size={34} />}
                  trailing={<Text>{money(share, counted.currency)}</Text>}
                  last={index === all.length - 1}
                />
              ))}
            </View>
            {canDeleteExpense(opened, me) && !mine?.left ? (
              <Button label={i18n.t("money.deleteExpense")} variant="danger" height={52} onPress={() => askDelete(opened)} />
            ) : null}
          </>
        ) : null}
      </Sheet>

      <Panel>
        <Field
          label={i18n.t("money.myPayment")}
          value={ibanValue}
          onChangeText={setIban}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder="FR76 ..."
          maxLength={42}
        />
        <Button
          label={i18n.t("money.savePayment")}
          variant="outline"
          height={44}
          disabled={iban === null}
          onPress={() =>
            void savePaymentDetails({
              iban: ibanValue.replace(/\s+/g, "").toUpperCase(),
            })
              .then(() => {
                setIban(null);
                showToast({ tone: "info", message: i18n.t("common.saved") });
                load();
              })
              .catch(showFailure(i18n))
          }
        />
      </Panel>
    </Screen>
  );
}

const styles = StyleSheet.create({
  transfer: { flexDirection: "row", alignItems: "center", gap: 10 },
  flex: { flex: 1 },
});
