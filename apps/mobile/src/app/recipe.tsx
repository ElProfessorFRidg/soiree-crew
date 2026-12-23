import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { RECIPES, recipeAbv, recipeVolume, servedMl, STAPLES, type RecipeIngredient } from "@/bar/recipes";
import { barText } from "@/bar/text";
import { logDrink } from "@/drinks/actions";
import { guessIcon } from "@/drinks/customOrder";
import { offerUndo } from "@/drinks/undoToast";
import { useT } from "@/i18n";
import { haptic } from "@/motion/haptics";
import { api } from "@/server/api";
import { useCrewData } from "@/server/crewData";
import { useVenueData } from "@/server/venueData";
import { newId, useAppStore } from "@/state/store";
import { useTheme } from "@/theme";
import { Button } from "@/ui/Button";
import { Panel, Segmented } from "@/ui/controls";
import { Screen } from "@/ui/Screen";
import { Stepper } from "@/ui/Stepper";
import { Numeral, Text } from "@/ui/Text";
import { showToast } from "@/ui/Toast";
import { RecipeArt } from "@/bar/RecipeArt";
import { showFailure } from "@/server/errors";

const OZ_PER_CL = 0.338;
/** The longest line of a shopping list, and the longest name of a drink. */
const LABEL_MAX = 60;
const NAME_MAX = 40;

/** O-67: the recipe card: measures in cl or oz for one or more glasses, steps, strength, and the shopping list. */
export default function RecipeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const i18n = useT();
  const theme = useTheme();
  const text = barText(i18n.language);
  const unitSystem = useAppStore((state) => state.preferences.unitSystem);
  const [unit, setUnit] = useState<"cl" | "oz">(unitSystem === "us_customary" ? "oz" : "cl");
  const [glasses, setGlasses] = useState(1);
  const [busy, setBusy] = useState(false);
  const hourCycle = useAppStore((state) => state.preferences.hourCycle);
  // Checked in somewhere that is not a home: the drinks are bought at the counter, not at the shop.
  const atBar = useVenueData((state) => {
    const here = state.openCheckIn?.venueId;
    return here ? !Object.values(state.byCrew).some((crew) => crew.venues.some((v) => v.id === here && v.kind === "home")) : false;
  });
  // The next party I'm going to, live or coming: where the shopping goes.
  const party = useCrewData((state) => {
    const now = Date.now();
    return [...state.parties].filter((p) => p.myResponse === "going" && p.closedAt === null && p.endsAt >= now).sort((a, b) => a.startsAt - b.startsAt)[0];
  });
  const recipe = RECIPES.find((r) => r.id === id);
  if (!recipe) return <Screen back>{null}</Screen>;
  const t = text.recipes[recipe.id as keyof typeof text.recipes];
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 });
  const amount = (cl: number) =>
    unit === "cl" ? `${i18n.number(Math.round(cl * glasses * 10) / 10)} cl` : `${i18n.number(Math.round(cl * glasses * OZ_PER_CL * 10) / 10)} oz`;

  const quantity = (ing: RecipeIngredient) => (ing.cl ? amount(ing.cl) : ing.count ? `${i18n.number(ing.count * glasses)} ${ing.unit ? text.units[ing.unit] : ""}`.trim() : "");
  // Before the party the recipe is a shopping list; once out, it is a glass in someone's hand.
  const ahead = party ? party.startsAt > Date.now() : false;

  /** For the number of glasses chosen above, and only what the list does not say yet: a second tap adds nothing. */
  const addToShopping = () => {
    if (!party) return;
    setBusy(true);
    const labels = recipe.ingredients.filter((i) => !STAPLES.has(i.id)).map((i) => [text.ingredients[i.id], quantity(i)].filter(Boolean).join(", ").slice(0, LABEL_MAX));
    void api<{ items: { label: string }[] }>(`/v1/parties/${party.id}/items`)
      .then(async ({ items }) => {
        const missing = labels.filter((label) => !items.some((item) => item.label === label));
        await Promise.all(missing.map((label) => api(`/v1/parties/${party.id}/items`, { method: "POST", body: { id: newId(), label } })));
        haptic.confirmed();
        showToast({ message: missing.length ? i18n.plural("bar.addedToList", missing.length, { party: party.name }) : i18n.t("bar.onList") });
      })
      .catch(showFailure(i18n))
      .finally(() => setBusy(false));
  };

  const logGlass = () => {
    const volumeMl = servedMl(recipe);
    const abv = recipeAbv(recipe);
    const drink = logDrink({ id: `recipe:${recipe.id}`, kind: "custom", volumeMl, abv, icon: guessIcon(volumeMl, abv), feminine: false, name: t.name.slice(0, NAME_MAX) }, Date.now());
    if (drink) offerUndo(drink, i18n, hourCycle);
  };

  return (
    <Screen
      back
      title={t.name}
      withToasts
      footer={
        <View style={styles.footer}>
          {party && (ahead || !atBar) ? (
            <Button label={i18n.t("bar.addToList", { party: party.name })} icon="plus" variant={ahead ? "primary" : "outline"} height={ahead ? 56 : 48} loading={busy} onPress={addToShopping} />
          ) : null}
          <Button label={i18n.t("bar.logGlass")} icon="glass" variant={ahead ? "outline" : "secondary"} height={ahead ? 48 : 56} onPress={logGlass} />
        </View>
      }
    >
      <View style={styles.art}>
        <RecipeArt recipe={recipe} size={160} />
      </View>
      <View style={styles.facts}>
        <View style={styles.fact}>
          <Numeral size={32} color={theme.amberText}>
            {percent.format(recipeAbv(recipe))}
          </Numeral>
          <Text variant="small">{i18n.t("bar.strength")}</Text>
        </View>
        <View style={styles.fact}>
          <Text variant="h2">{text.difficulty[recipe.difficulty]}</Text>
          <Text variant="small">{text.categories[recipe.category]}</Text>
        </View>
        <View style={styles.fact}>
          <Numeral size={32}>{i18n.t("bar.minutes", { minutes: recipe.minutes })}</Numeral>
          <Text variant="small">{i18n.t("bar.time")}</Text>
        </View>
      </View>

      <View style={styles.controls}>
        <Stepper value={glasses} min={1} max={12} onChange={setGlasses} decreaseLabel={i18n.t("bar.fewer")} increaseLabel={i18n.t("bar.more")} />
        <Text style={styles.flex}>{i18n.plural("bar.glasses", glasses)}</Text>
        <View style={styles.unit}>
        <Segmented<"cl" | "oz">
          accessibilityLabel={i18n.t("bar.unit")}
          value={unit}
          items={[
            { value: "cl", label: "cl" },
            { value: "oz", label: "oz" },
          ]}
          onChange={setUnit}
        />
        </View>
      </View>

      <Panel>
        <Text variant="label">{i18n.t("bar.ingredients")}</Text>
        {recipe.ingredients.map((ing) => (
          <View key={ing.id} style={[styles.line, { borderBottomColor: theme.line }]}>
            <Text style={styles.flex}>{text.ingredients[ing.id]}</Text>
            <Text variant="h3">
              {ing.top && ing.cl ? i18n.t("bar.topUp", { amount: amount(ing.cl) }) : quantity(ing)}
            </Text>
          </View>
        ))}
        <Text variant="small">{i18n.t("bar.volume", { amount: amount(recipeVolume(recipe)) })}</Text>
      </Panel>

      <Text variant="label">{i18n.t("bar.steps")}</Text>
      {t.steps.map((step, index) => (
        <View key={step} style={styles.step}>
          <Text variant="h3" color={theme.amberText} style={styles.stepNumber}>
            {index + 1}
          </Text>
          <Text style={styles.flex}>{step}</Text>
        </View>
      ))}
      <Text variant="small">{i18n.t("bar.estimate")}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { gap: 8 },
  unit: { width: 112 },
  art: { alignItems: "center" },
  facts: { flexDirection: "row", gap: 12 },
  fact: { flex: 1, gap: 2 },
  controls: { flexDirection: "row", alignItems: "center", gap: 12 },
  line: { flexDirection: "row", alignItems: "center", minHeight: 44, borderBottomWidth: StyleSheet.hairlineWidth, gap: 10 },
  step: { flexDirection: "row", gap: 12 },
  stepNumber: { width: 20 },
  flex: { flex: 1 },
});
