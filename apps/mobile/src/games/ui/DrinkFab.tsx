import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { radius, size } from "@crew/design-tokens";
import { lastDrink, logDrink } from "@/drinks/actions";
import { defaultPreset, presetFromEntry } from "@/drinks/presets";
import { offerUndo } from "@/drinks/undoToast";
import { useT } from "@/i18n";
import { useAppStore } from "@/state/store";
import { useTheme } from "@/theme";
import { Icon } from "@/ui/Icon";
import { ScalePressable } from "@/ui/Pressable";
import { useGameUi } from "../hooks";
import { useGameT } from "../i18n";

/**
 * O-32: logs "same again" for the phone's owner without leaving the game, with the usual undo toast.
 * One tap, no long-press, never pauses a game timer. Game penalties never come through here.
 */
export function DrinkFab({ style, inHeader = false }: { style?: StyleProp<ViewStyle>; /** One of the header's buttons instead of a floating one. */ inHeader?: boolean }) {
  const theme = useTheme();
  const i18n = useT();
  const g = useGameT();
  const ui = useGameUi();
  const preferences = useAppStore((s) => s.preferences);
  const box = inHeader ? size.iconButton : ui.big ? 72 : size.fab;

  const onPress = () => {
    const last = lastDrink();
    const preset = last ? presetFromEntry(last) : defaultPreset(preferences.unitSystem);
    const drink = logDrink(preset, Date.now());
    if (drink) offerUndo(drink, i18n, preferences.hourCycle);
  };

  return (
    <ScalePressable
      onPress={onPress}
      accessibilityLabel={g.t("shell.addDrink")}
      pressedScale={0.92}
      hitSlop={6}
      style={[styles.centre, inHeader ? null : styles.floating, { width: box, height: box, borderRadius: inHeader ? radius.iconButton : box / 2, backgroundColor: theme.amber }, style]}
    >
      <Icon name="glass" size={inHeader ? 22 : ui.big ? 30 : 24} color={theme.onAccent} />
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  centre: { alignItems: "center", justifyContent: "center" },
  floating: {
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
});
