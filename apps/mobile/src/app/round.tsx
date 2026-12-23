import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { formatMoney, parseAmount } from "@crew/money";
import { Field } from "@/crew/Field";
import { useCrewNames } from "@/crew/names";
import { sortedCustomDrinks } from "@/drinks/customDrinks";
import { drinkLabel } from "@/drinks/display";
import { drivingParty, pourNow } from "@/drinks/pourNow";
import { defaultPreset, presetFromCustom, presetsFor, type DrinkPreset } from "@/drinks/presets";
import { useT } from "@/i18n";
import { RoundReply } from "@/money/RoundReply";
import { roundCurrency, roundLoggedKey, roundMembers } from "@/money/rounds";
import { haptic } from "@/motion/haptics";
import { pull } from "@/server/connection";
import { useCrewData } from "@/server/crewData";
import { fetchRounds, logRound, type RoundsState } from "@/server/moneyData";
import { useSession } from "@/server/session";
import { useFormId } from "@/state/formId";
import { useAppStore } from "@/state/store";
import { Button } from "@/ui/Button";
import { Chip } from "@/ui/controls";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { showToast } from "@/ui/Toast";
import { showFailure, failureMessage } from "@/server/errors";

/** N-18: a round to log, or the one a notification is about. */
export default function RoundScreen() {
  const { partyId, roundId } = useLocalSearchParams<{ partyId: string; roundId?: string }>();
  return roundId ? <RoundReply key={roundId} partyId={partyId} roundId={roundId} /> : <LogRound partyId={partyId} />;
}

/** N-18: one tap logs a drink for everyone in the round and the expense in the party pool. */
function LogRound({ partyId }: { partyId: string }) {
  const i18n = useT();
  const me = useSession((state) => state.session?.userId);
  const preferences = useAppStore((state) => state.preferences);
  const customDrinks = sortedCustomDrinks(useAppStore((state) => state.customDrinks));
  // A round starts from what I have in my glass tonight; whoever drives buys for the others.
  const [usual] = useState<DrinkPreset>(() => (drivingParty() ? defaultPreset(preferences.unitSystem) : pourNow()));
  const known: DrinkPreset[] = [...customDrinks.map(presetFromCustom), ...presetsFor(preferences.unitSystem)];
  const presets = known.some((preset) => preset.id === usual.id) ? known.map((preset) => (preset.id === usual.id ? usual : preset)) : [usual, ...known];
  const [state, setState] = useState<RoundsState | null>(null);
  const [payer, setPayer] = useState<string | undefined>(undefined);
  /** Only what I ticked or unticked myself: the rest follows who is there and what is in the glass. */
  const [picked, setPicked] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [drink, setDrink] = useState<DrinkPreset>(usual);
  const [amountText, setAmountText] = useState("");
  const [sending, setSending] = useState(false);
  const [roundId] = useFormId();

  useEffect(() => {
    void fetchRounds(partyId)
      .then((data) => {
        setState(data);
        setPayer(data.nextPayerId ?? me);
      })
      .catch(showFailure(i18n));
  }, [partyId, me, i18n]);

  const amount = amountText.trim() ? parseAmount(amountText) : 0;
  const crewId = useCrewData((s) => s.parties.find((p) => p.id === partyId)?.crewId);
  const crewName = useCrewNames(crewId);
  const nameOf = (p: { userId: string; name: string }) => (p.userId === me ? i18n.t("common.you") : crewName(p.userId, p.name));
  const who = roundMembers(state?.present ?? [], picked, drink.abv, me);
  const currency = roundCurrency(state, preferences.currency);
  const ready = !!state && !!payer && who.length > 0 && amount !== null;

  const submit = () => {
    if (!ready || amount === null || !payer) return;
    setSending(true);
    void logRound(partyId, {
      id: roundId,
      payerId: payer,
      memberIds: who,
      drink: { presetId: drink.id, kind: drink.kind, volumeMl: drink.volumeMl, abv: drink.abv, ...(drink.name ? { name: drink.name } : {}) },
      amount,
      currency,
      description: `${i18n.t("money.round")} · ${drinkLabel(drink, i18n)}`,
    })
      .then(() => {
        haptic.cheers();
        void pull().catch(() => undefined);
        showToast({ tone: "info", message: i18n.t(roundLoggedKey(amount)) });
        router.back();
      })
      .catch((error: unknown) => {
        setSending(false);
        showToast({ tone: "danger", message: failureMessage(error, i18n) });
        // The party may have got its pool, in another currency, while this was open.
        void fetchRounds(partyId).then(setState).catch(() => undefined);
      });
  };

  return (
    <Screen
      back
      title={i18n.t("money.logRound")}
      withToasts
      footer={<Button label={i18n.t("money.logRound")} icon="glass" height={60} disabled={!ready} loading={sending} onPress={submit} />}
    >
      <Text variant="label">{i18n.t("money.payer")}</Text>
      <View style={styles.chips}>
        {state?.present.map((p) => (
          <Chip key={p.userId} label={nameOf(p)} selected={payer === p.userId} onPress={() => setPayer(p.userId)} icon={p.userId === state.nextPayerId ? "crown" : undefined} />
        ))}
      </View>

      <Text variant="label">{i18n.t("money.roundWho")}</Text>
      <View style={styles.chips}>
        {state?.present.map((p) => (
          <Chip
            key={p.userId}
            label={nameOf(p)}
            selected={who.includes(p.userId)}
            onPress={() => setPicked((current) => new Map(current).set(p.userId, !who.includes(p.userId)))}
          />
        ))}
      </View>

      <Text variant="label">{i18n.t("money.roundDrink")}</Text>
      <View style={styles.chips}>
        {presets.map((preset) => (
          <Chip key={preset.id} label={drinkLabel(preset, i18n)} icon={`glass:${preset.icon}`} selected={drink.id === preset.id} onPress={() => setDrink(preset)} />
        ))}
      </View>

      <Field
        label={currency === preferences.currency ? i18n.t("money.roundAmount") : i18n.t("money.roundAmountIn", { currency })}
        value={amountText}
        onChangeText={setAmountText}
        keyboardType="decimal-pad"
        placeholder={formatMoney(who.length * 700, currency, i18n.locale)}
        error={amount === null ? i18n.t("money.amountInvalid") : null}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
