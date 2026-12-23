import { search } from "@crew/fuzzy";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { MIN_QUERY } from "@/bar/browse";
import { makeable, MIXER_INGREDIENTS, usefulNext, type IngredientId } from "@/bar/recipes";
import { barText } from "@/bar/text";
import { Field } from "@/crew/Field";
import { useT } from "@/i18n";
import { haptic } from "@/motion/haptics";
import { useAppStore } from "@/state/store";
import { useTheme } from "@/theme";
import { Button } from "@/ui/Button";
import { Chip, Row } from "@/ui/controls";
import { Icon } from "@/ui/Icon";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";

/** Ingredients offered first, then how many more each choice brings. */
const FIRST = 14;
const MORE = 4;
/** Recipes shown that still miss something. */
const NEAR = 8;

/** O-69: "what can I make?" from the bottles and the fridge. The choice stays on the phone. */
export default function MixerScreen() {
  const i18n = useT();
  const theme = useTheme();
  const text = barText(i18n.language);
  const haveList = useAppStore((state) => state.barHave);
  const have = new Set(haveList as IngredientId[]);
  const results = have.size ? makeable(have) : [];
  const away = (count: number) => results.filter((r) => r.missing.length === count);
  const ready = away(0);
  const near = away(1);
  const groups = [
    { title: i18n.plural("bar.canMake", ready.length), list: ready },
    { title: i18n.t("bar.oneAway"), list: near.slice(0, NEAR) },
    { title: i18n.t("bar.needMore"), list: ready.length || near.length ? [] : away(2).slice(0, NEAR) },
  ].filter((group) => group.list.length);
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  // What I have, then what goes with it. Chips never move under a thumb: new ones only join the end.
  const [offered, setOffered] = useState<IngredientId[]>(() => [...have, ...usefulNext(have, FIRST)]);
  const names = useMemo(() => MIXER_INGREDIENTS.map((id) => ({ value: id, names: [text.ingredients[id]] })), [text]);
  const sorted = useMemo(() => [...MIXER_INGREDIENTS].sort((a, b) => text.ingredients[a].localeCompare(text.ingredients[b], i18n.locale)), [text, i18n.locale]);
  const searching = query.trim().length >= MIN_QUERY;
  const shown = searching ? search(query, names, FIRST) : all ? sorted : offered;

  const toggle = (id: IngredientId) => {
    haptic.select();
    if (!have.has(id)) {
      const next = usefulNext(new Set([...have, id]), FIRST).filter((other) => other !== id && !offered.includes(other));
      setOffered((list) => [...list, ...(list.includes(id) ? [] : [id]), ...next.slice(0, MORE)]);
      setQuery("");
    }
    useAppStore.setState((s) => ({ barHave: s.barHave.includes(id) ? s.barHave.filter((x) => x !== id) : [...s.barHave, id] }));
  };

  return (
    <Screen back title={i18n.t("bar.mixer")}>
      <Field label={i18n.t("bar.haveWhat")} placeholder={i18n.t("bar.havePlaceholder")} value={query} onChangeText={setQuery} autoCorrect={false} returnKeyType="done" maxLength={40} />
      <View style={styles.chips}>
        {shown.map((id) => (
          <Chip key={id} label={text.ingredients[id]} selected={have.has(id)} onPress={() => toggle(id)} />
        ))}
      </View>
      {searching && !shown.length ? <Text>{i18n.t("bar.noIngredient", { query: query.trim() })}</Text> : null}
      {all || searching ? null : <Button label={i18n.t("bar.allIngredients")} variant="outline" height={44} onPress={() => setAll(true)} />}
      {groups.map((group) => (
        <View key={group.title} style={styles.group}>
          <Text variant="h3">{group.title}</Text>
          <View>
            {group.list.map(({ recipe, missing }, index, list) => (
              <Row
                key={recipe.id}
                title={text.recipes[recipe.id as keyof typeof text.recipes].name}
                subtitle={missing.length ? i18n.t("bar.missing", { list: missing.map((m) => text.ingredients[m].toLocaleLowerCase(i18n.locale)).join(", ") }) : undefined}
                leading={<View style={[styles.swatch, { backgroundColor: recipe.colour }]} />}
                trailing={<Icon name={missing.length ? "chev" : "check"} color={missing.length ? theme.textMuted : theme.okText} />}
                onPress={() => router.push({ pathname: "/recipe", params: { id: recipe.id } })}
                last={index === list.length - 1}
              />
            ))}
          </View>
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  group: { gap: 4 },
  swatch: { width: 28, height: 28, borderRadius: 8 },
});
