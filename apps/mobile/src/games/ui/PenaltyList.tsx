import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { duration, radius } from "@crew/design-tokens";
import type { ForfeitContent, PenaltyLine } from "@crew/games";
import { haptic } from "@/motion/haptics";
import { useTheme } from "@/theme";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { Text } from "@/ui/Text";
import { useGameUi } from "../hooks";
import { useGameT } from "../i18n";
import type { TablePlayer } from "../store";
import { Tremble } from "./motion";
import { usePayers } from "./penalties";

interface Props {
  lines: readonly PenaltyLine[];
  players: readonly TablePlayer[];
  wasted: ReadonlySet<string>;
  forfeits: ForfeitContent;
  /** Show "nobody takes anything" when the list is empty. */
  showNobody?: boolean;
}

/** Penalties of the round, one row per person (the rules are in penalties.ts). */
export function PenaltyList({ lines, players, wasted, forfeits, showNobody }: Props) {
  const theme = useTheme();
  const g = useGameT();
  const ui = useGameUi();
  const payers = usePayers(lines, players, wasted, forfeits);
  useEffect(() => {
    if (lines.length > 0) haptic.error();
  }, [lines]);

  if (lines.length === 0) {
    return showNobody ? (
      <Text variant="h3" align="center">
        {g.t("penalty.nobody")}
      </Text>
    ) : null;
  }

  return (
    <Tremble trigger={lines} calm={ui.calmMotion} style={styles.list}>
      {payers.map(({ player, offer, label, forfeit, draw, swap }) => {
        return (
          <Animated.View key={player.id} entering={FadeIn.duration(duration.enter)} style={[styles.row, { backgroundColor: theme.surface2 }]}>
            <View style={styles.line}>
              <Avatar personId={player.id} name={player.name} size={ui.big ? 48 : 36} />
              <View style={styles.text}>
                <Text variant="h3" style={ui.big ? styles.bigName : null}>
                  {player.name}
                </Text>
                <Text color={offer.kind === "water_or_forfeit" ? theme.tint.waterText : theme.textSoft} style={ui.big ? styles.bigOffer : null}>
                  {label}
                </Text>
              </View>
              {draw ? (
                <Button
                  label={g.t("penalty.drawForfeit")}
                  variant="outline"
                  height={ui.big ? 64 : 40}
                  accessibilityLabel={g.t("penalty.drawForfeitFor", { name: player.name })}
                  onPress={draw}
                />
              ) : null}
            </View>
            {forfeit ? (
              <Animated.View key={forfeit} entering={FadeIn.duration(duration.enter)} style={[styles.forfeit, { backgroundColor: theme.tint.amberBg }]} accessibilityLabel={`${g.t("penalty.forfeitFor", { name: player.name })}. ${forfeit}`}>
                <Text color={theme.tint.amberTextStrong} style={ui.big ? styles.bigOffer : null}>
                  {forfeit}
                </Text>
              </Animated.View>
            ) : null}
            {swap ? (
              <Button
                label={g.t("penalty.another")}
                variant="outline"
                height={ui.big ? 64 : 40}
                accessibilityLabel={g.t("penalty.anotherFor", { name: player.name })}
                onPress={swap}
              />
            ) : null}
          </Animated.View>
        );
      })}
    </Tremble>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  row: { borderRadius: radius.tile, padding: 12, gap: 10 },
  line: { flexDirection: "row", alignItems: "center", gap: 12 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  forfeit: { borderRadius: radius.buttonSmall, padding: 12 },
  bigName: { fontSize: 20, lineHeight: 24 },
  bigOffer: { fontSize: 18, lineHeight: 24 },
});
