import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { formatMoney, parseAmount } from "@crew/money";
import { Field } from "@/crew/Field";
import { useT } from "@/i18n";
import { useCrewNames } from "@/crew/names";
import { haptic } from "@/motion/haptics";
import { usePeople } from "@/party/people";
import { ApiError } from "@/server/api";
import { useLiveParty } from "@/server/crewData";
import { useDefaultGroup } from "@/server/defaultCrew";
import { createPool, fetchFormerPools, fetchPartySpend, fetchPools, fetchRounds, type FormerPool, type PoolSummary, type RoundsState } from "@/server/moneyData";
import { checkBudget } from "@/money/budgetAlert";
import { budgetLine, foldPools } from "@/money/pools";
import { Chip } from "@/ui/controls";
import { useSession } from "@/server/session";
import { setPreferences } from "@/state/preferences";
import { useAppStore } from "@/state/store";
import { useTheme } from "@/theme";
import { Button } from "@/ui/Button";
import { Panel, Row } from "@/ui/controls";
import { Icon } from "@/ui/Icon";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { showToast } from "@/ui/Toast";
import { useDraft } from "@/state/drafts";
import { useFormId } from "@/state/formId";
import { showFailure } from "@/server/errors";

/**
 * N-20: tonight's spending is my share of the party's pools and of expenses tied to the party,
 * counted by the server the same way as for the 90 % and 100 % alerts (checkBudget).
 */
function useTonightSpent(partyId: string | undefined, currency: string, refresh: number): number | null {
  const [spent, setSpent] = useState<number | null>(null);
  useEffect(() => {
    let current = true;
    setSpent(null);
    if (partyId) {
      void fetchPartySpend(partyId)
        .then((data) => {
          if (current) setSpent(data.spent.find((s) => s.currency === currency)?.amount ?? 0);
        })
        .catch(() => { if (current) setSpent(null); });
      void checkBudget();
    }
    return () => { current = false; };
  }, [partyId, currency, refresh]);
  return spent;
}

/** An older server refuses a guest whose party has no pot yet: for them there is simply none. */
const noneYet = (error: unknown): { pools: PoolSummary[]; former: FormerPool[] } => {
  if (error instanceof ApiError && error.failure.kind === "http" && error.failure.status === 404) return { pools: [], former: [] };
  throw error;
};

export default function MoneyScreen() {
  const i18n = useT();
  const theme = useTheme();
  const { crewId } = useLocalSearchParams<{ crewId?: string }>();
  const live = useLiveParty();
  // The pots are the crew's I came from, or the party's: a night without a crew has its own.
  const party = live?.party;
  const groupId = useDefaultGroup(crewId);
  const people = usePeople(groupId, party?.crewId === groupId ? party?.id : null);
  const me = useSession((state) => state.session?.userId);
  const preferences = useAppStore((state) => state.preferences);
  const [pools, setPools] = useState<PoolSummary[]>([]);
  const [former, setFormer] = useState<FormerPool[]>([]);
  const [showFolded, setShowFolded] = useState(false);
  const [rounds, setRounds] = useState<RoundsState | null>(null);
  const [poolName, setPoolName, clearPoolName] = useDraft("money:pool-name");
  const [poolId, renewPoolId] = useFormId();
  const [creating, setCreating] = useState(false);
  const [budgetInput, setBudgetInput] = useState("");
  // O-70: who the new pool is for. Everyone by default; unticking leaves someone out.
  const [leftOut, setLeftOut] = useState<Set<string>>(new Set());
  const [refresh, setRefresh] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const requestGeneration = useRef(0);
  const previousContext = useRef("");

  // Keyed on ids: useLiveParty builds a new object on every render.
  const crewKey = groupId;
  const partyKey = live?.party.id;
  const load = useCallback(async () => {
    const request = ++requestGeneration.current;
    const context = `${crewKey ?? ""}:${partyKey ?? ""}:${me ?? ""}`;
    if (previousContext.current !== context) {
      previousContext.current = context;
      setPools([]);
      setFormer([]);
      setRounds(null);
    }
    const [poolResult, roundResult] = await Promise.allSettled([
      // Without a crew only the pools of the ones I left remain; an older server does not know them.
      crewKey
        ? fetchPools(crewKey).catch(noneYet)
        : fetchFormerPools().then((data) => ({ pools: [] as PoolSummary[], former: data.former })).catch(() => ({ pools: [] as PoolSummary[], former: [] as FormerPool[] })),
      partyKey ? fetchRounds(partyKey) : Promise.resolve(null),
    ]);
    if (request !== requestGeneration.current) return;
    if (poolResult.status === "fulfilled") {
      setPools(poolResult.value.pools);
      setFormer(poolResult.value.former ?? []);
    }
    if (roundResult.status === "fulfilled") setRounds(roundResult.value);
    setLoadError(poolResult.status === "rejected" || roundResult.status === "rejected");
    setRefresh((n) => n + 1);
  }, [crewKey, partyKey, me]);
  useFocusEffect(useCallback(() => {
    void load();
    return () => { requestGeneration.current += 1; };
  }, [load]));

  const spent = useTonightSpent(partyKey, preferences.currency, refresh);
  const money = (amount: number, currency = preferences.currency) => formatMoney(amount, currency, i18n.locale);
  const budget = preferences.partyBudget;
  const ratio = budget && spent !== null ? spent / budget : 0;
  const crewName = useCrewNames(groupId);
  const nextPayer = rounds?.present.find((p) => p.userId === rounds.nextPayerId);
  const line = budgetLine(!!partyKey, spent);
  const { shown, folded } = foldPools(pools, Date.now());
  const poolRows = (list: readonly (PoolSummary | FormerPool)[]) => (
    <View>
      {list.map((pool, index) => (
        <Row
          key={pool.id}
          title={"crewName" in pool ? `${pool.name} · ${pool.crewName}` : pool.name}
          subtitle={
            pool.myBalance > 0
              ? i18n.t("money.owedToYou", { amount: money(pool.myBalance, pool.currency) })
              : pool.myBalance < 0
                ? i18n.t("money.youOwe", { amount: money(-pool.myBalance, pool.currency) })
                : i18n.t("money.settled")
          }
          trailing={<Icon name="chev" color={theme.textMuted} />}
          onPress={() => router.push({ pathname: "/pool", params: { id: pool.id } })}
          last={index === list.length - 1}
        />
      ))}
    </View>
  );
  const nextName = nextPayer ? crewName(nextPayer.userId, nextPayer.name) : undefined;

  return (
    <Screen back title={i18n.t("money.title")} withToasts onRefresh={load}>
      {loadError ? (
        <Panel>
          <Text color={theme.dangerText}>{i18n.t("crew.offline")}</Text>
          <Button label={i18n.t("common.retry")} variant="secondary" height={44} onPress={() => void load()} />
        </Panel>
      ) : null}
      <Panel>
        <Text variant="h3">{i18n.t("money.round")}</Text>
        {live && rounds ? (
          <>
            <Text>{rounds.nextPayerId === me ? i18n.t("money.nextPayerMe") : nextName ? i18n.t("money.nextPayer", { name: nextName }) : ""}</Text>
            <Button label={i18n.t("money.logRound")} icon="glass" height={56} onPress={() => router.push({ pathname: "/round", params: { partyId: live.party.id } })} />
          </>
        ) : (
          <Text variant="small">{i18n.t("money.roundNoParty")}</Text>
        )}
      </Panel>

      <Panel>
        <Text variant="h3">{i18n.t("money.budget")}</Text>
        {budget ? (
          <>
            <Text>
              {line === "perNight"
                ? i18n.t("money.budgetPerNight", { budget: money(budget) })
                : line === "waiting"
                  ? i18n.t("common.waitingNetwork")
                  : i18n.t("money.budgetSpent", { spent: money(spent ?? 0), budget: money(budget) })}
            </Text>
            {/* Budget bar colours from DESIGN.md §4: ok under 70 %, amber to 90 %, danger beyond. */}
            {spent !== null ? <View style={[styles.bar, { backgroundColor: theme.surfaceRaised }]}>
              <View
                style={{
                  width: `${Math.min(100, ratio * 100)}%`,
                  height: "100%",
                  backgroundColor: ratio >= 0.9 ? theme.danger : ratio >= 0.7 ? theme.amber : theme.ok,
                }}
              />
            </View> : null}
            {line === "waiting" ? null : ratio >= 1 ? (
              <Text color={theme.dangerText}>{i18n.t("money.budgetOver")}</Text>
            ) : ratio >= 0.9 ? (
              <Text color={theme.amberText}>{i18n.t("money.budgetNear")}</Text>
            ) : (
              <Text variant="small">{i18n.t("money.budgetWarnAt")}</Text>
            )}
            <Button label={i18n.t("money.budgetRemove")} variant="outline" height={40} onPress={() => setPreferences({ partyBudget: null })} />
          </>
        ) : (
          <View style={styles.inline}>
            <View style={styles.flex}>
              <Field label={i18n.t("money.amount")} value={budgetInput} onChangeText={setBudgetInput} keyboardType="decimal-pad" placeholder={money(5000)} />
            </View>
            <Button
              label={i18n.t("money.budgetSet")}
              variant="secondary"
              height={52}
              onPress={() => {
                const amount = parseAmount(budgetInput);
                if (!amount) {
                  showToast({ tone: "danger", message: i18n.t("money.amountInvalid") });
                  return;
                }
                haptic.select();
                setPreferences({ partyBudget: amount });
                setBudgetInput("");
              }}
            />
          </View>
        )}
      </Panel>

      <Text variant="label">{i18n.t("money.pools")}</Text>
      {!loadError && pools.length === 0 ? <Text>{i18n.t("money.noPool")}</Text> : null}
      {poolRows(shown)}
      {folded.length ? (
        showFolded ? (
          poolRows(folded)
        ) : (
          <Button label={i18n.plural("money.oldPools", folded.length)} variant="outline" height={44} onPress={() => setShowFolded(true)} />
        )
      ) : null}
      {former.length ? (
        <>
          <Text variant="label">{i18n.t("money.formerPools")}</Text>
          {poolRows(former)}
        </>
      ) : null}

      {groupId && people.length ? (
        <Panel>
          <Field label={i18n.t("money.newPool")} placeholder={i18n.t("money.poolName")} value={poolName} onChangeText={setPoolName} maxLength={60} />
          {people.length > 1 ? (
            <>
              <Text variant="label">{i18n.t("money.whoIsIn")}</Text>
              <View style={styles.chips}>
                {people.map((m) => (
                  <Chip
                    key={m.id}
                    label={m.id === me ? i18n.t("common.you") : crewName(m.id, m.displayName)}
                    // I am always in my own pool.
                    selected={m.id === me || !leftOut.has(m.id)}
                    {...(m.id === me
                      ? {}
                      : {
                          onPress: () =>
                            setLeftOut((current) => {
                              const next = new Set(current);
                              if (next.has(m.id)) next.delete(m.id);
                              else next.add(m.id);
                              return next;
                            }),
                        })}
                  />
                ))}
              </View>
            </>
          ) : null}
          <Button
            label={i18n.t("money.create")}
            variant="secondary"
            height={44}
            disabled={!poolName.trim()}
            loading={creating}
            onPress={() => {
              setCreating(true);
              void createPool(groupId, {
                id: poolId,
                name: poolName.trim(),
                currency: preferences.currency,
                ...(party && party.crewId === groupId && (party.withoutCrew || party.guest) ? { partyId: party.id } : {}),
                memberIds: people.map((m) => m.id).filter((id) => id === me || !leftOut.has(id)),
              })
                .then(() => {
                  clearPoolName();
                  setLeftOut(new Set());
                  renewPoolId();
                  router.push({ pathname: "/pool", params: { id: poolId } });
                })
                .catch(showFailure(i18n))
                .finally(() => setCreating(false));
            }}
          />
        </Panel>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  bar: { height: 14, borderRadius: 7, overflow: "hidden" },
  inline: { flexDirection: "row", alignItems: "flex-end", gap: 10 },
  flex: { flex: 1 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
