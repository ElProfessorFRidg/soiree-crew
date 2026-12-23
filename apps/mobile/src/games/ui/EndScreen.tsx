import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import { radius } from "@crew/design-tokens";
import { useTheme } from "@/theme";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { Numeral, Text } from "@/ui/Text";
import { useGameUi } from "../hooks";
import { useGameT } from "../i18n";
import type { NextGame } from "../store";
import { SharePicture, useGameEnd, type GameEndInput } from "./gameEnd";
import { FadeInAfter } from "./motion";

export { topOf, type GameRecord } from "./gameEnd";

interface Props extends GameEndInput {
  onAgain: (next?: NextGame) => void;
}

/** O-47 result as a list: penalties per player, the game's record, share, play again. */
export function EndScreen({ onAgain, ...input }: Props) {
  const { players, activeIds, endReason, session } = input;
  const theme = useTheme();
  const g = useGameT();
  const ui = useGameUi();
  const end = useGameEnd(input);
  const { ranking, winner, finished, recordLine, takeoverBy, challenger, gone, sharing, share } = end;

  return (
    <View style={styles.wrap}>
      <Text variant="h1" accessibilityRole="header">
        {g.t("end.title")}
      </Text>
      {endReason === "notEnoughPlayers" ? (
        <Text>{g.t("end.notEnough")}</Text>
      ) : null}
      {finished ? (
        <Text variant="h3">
          {winner
            ? g.t("end.winner", { name: winner.name })
            : g.t("end.noWinner")}
        </Text>
      ) : null}
      {takeoverBy ? (
        <FadeInAfter delayMs={0}>
          <View
            style={[styles.record, { backgroundColor: theme.tint.amberBg }]}
            accessibilityLiveRegion="polite"
          >
            <Text variant="h3" color={theme.tint.amberTextStrong}>
              {g.t("end.takeover", { name: takeoverBy })}
            </Text>
          </View>
        </FadeInAfter>
      ) : null}
      {recordLine ? (
        <View
          style={[styles.record, { backgroundColor: theme.tint.amberBg }]}
        >
          <Text variant="h3" color={theme.tint.amberTextStrong}>
            {recordLine}
          </Text>
        </View>
      ) : null}
      <Text variant="label">{g.t("end.standings")}</Text>
      <View>
        {ranking.map(({ player, penalties }, index) => (
          <FadeInAfter key={player.id} delayMs={index * 80}>
            <View style={[styles.row, { borderBottomColor: theme.line }]}>
              <Avatar
                personId={player.id}
                name={player.name}
                size={ui.big ? 48 : 38}
                faded={!activeIds.has(player.id)}
              />
              <Text variant="h3" style={styles.name}>
                {player.name}
              </Text>
              <Numeral size={ui.big ? 40 : 30}>{String(penalties)}</Numeral>
            </View>
          </FadeInAfter>
        ))}
      </View>
      <Button
        label={g.t("end.share")}
        icon="share"
        variant="secondary"
        height={ui.secondary}
        loading={sharing}
        onPress={share}
      />
      {/* A duel with people waiting: the winner stays, the longest wait comes in. */}
      {challenger && winner ? (
        <Button
          label={g.t("end.next", { next: challenger.name, winner: winner.name })}
          height={ui.action}
          onPress={() => onAgain({ seats: [winner.id, challenger.id], gone })}
        />
      ) : null}
      <Button
        label={g.t("end.again")}
        variant={challenger && winner ? "secondary" : "primary"}
        height={challenger && winner ? ui.secondary : ui.action}
        onPress={() => onAgain({ seats: players.map((p) => p.id), gone })}
      />
      <Button
        label={g.t("end.otherGames")}
        variant="outline"
        height={ui.secondary}
        onPress={() => router.replace("/(tabs)/games")}
      />

      <SharePicture end={end} session={session} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  record: { borderRadius: radius.card, padding: 16 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 58,
    borderBottomWidth: 1,
  },
  name: { flex: 1 },
});
