import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn, LinearTransition, ZoomIn } from "react-native-reanimated";
import { duration, radius } from "@crew/design-tokens";
import { championOf, drawTeams, makeBracket, mathRandom, MAX_TEAMS, nextMatch, setWinner, type Bracket } from "@crew/games";
import { Field } from "@/crew/Field";
import { useComputedGameUi, useTonightsTable, type GameUi } from "@/games/hooks";
import { useGameT } from "@/games/i18n";
import { KnownPlayers } from "@/games/KnownPlayers";
import { addTablePlayer, removeTablePlayer, useGamesStore } from "@/games/store";
import { useT } from "@/i18n";
import { easings } from "@/motion/easing";
import { haptic } from "@/motion/haptics";
import { INK } from "@/night/colours";
import { clearOldTeams, NO_TEAMS, TEAM_NAMES, teamTones, useTeams, usualCount } from "@/night/teams";
import { Winner } from "@/night/Winner";
import { useTheme } from "@/theme";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { confirmAction } from "@/ui/confirm";
import { Icon } from "@/ui/Icon";
import { useContentLayout } from "@/ui/layout";
import { ScalePressable } from "@/ui/Pressable";
import { Screen } from "@/ui/Screen";
import { Stepper } from "@/ui/Stepper";
import { Text } from "@/ui/Text";

/** O-92: teams drawn among whoever is at the table, and a knockout for any game with a winner. */
export default function TeamsScreen() {
  const i18n = useT();
  const ui = useComputedGameUi();
  const { teams, bracket } = useTeams();
  useTonightsTable();
  useEffect(() => clearOldTeams(Date.now()), []);
  const nameOf = (index: number) => i18n.t(`night.teams.names.${TEAM_NAMES[index]!}`);

  const redo = async () => {
    if (bracket && !(await confirmAction({ title: i18n.t("night.teams.redoConfirm"), confirmLabel: i18n.t("night.teams.redo"), cancelLabel: i18n.t("common.back"), destructive: true, large: ui.big }))) return;
    haptic.select();
    useTeams.setState((s) => ({ ...NO_TEAMS, count: s.count }));
  };
  return (
    // Each step starts from the top of the page.
    <Screen key={bracket ? "cup" : teams.length ? "teams" : "draw"} back title={i18n.t("night.teams.title")} withToasts>
      {!teams.length ? <Draw ui={ui} /> : bracket ? <Tournament teams={teams} bracket={bracket} ui={ui} nameOf={nameOf} /> : <Teams teams={teams} ui={ui} nameOf={nameOf} />}
      {teams.length ? <Button label={i18n.t("night.teams.redo")} variant="outline" height={ui.secondary} onPress={() => void redo()} /> : null}
    </Screen>
  );
}

const draw = (names: readonly string[], count: number) => {
  haptic.confirmed();
  useTeams.setState({ teams: drawTeams(names, count, mathRandom), bracket: null, at: Date.now() });
};

function Draw({ ui }: { ui: GameUi }) {
  const i18n = useT();
  const g = useGameT();
  const table = useGamesStore((s) => s.table);
  const wanted = useTeams((s) => s.count);
  const [name, setName] = useState("");
  const most = Math.min(MAX_TEAMS, table.length);
  const count = Math.max(2, Math.min(wanted ?? usualCount(table.length), most));
  const add = () => {
    if (!addTablePlayer(name)) return;
    haptic.select();
    setName("");
  };
  return (
    <>
      <View style={styles.people}>
        {table.map((p) => (
          <Animated.View key={p.id} entering={ZoomIn.duration(duration.pop).easing(easings.overshoot)} layout={LinearTransition.duration(duration.toggle)}>
            <ScalePressable accessibilityRole="button" accessibilityLabel={g.t("setup.remove", { name: p.name })} onPress={() => removeTablePlayer(p.id)} style={styles.person}>
              <Avatar personId={p.id} name={p.name} size={ui.big ? 64 : 52} />
              <Text variant="tag" align="center" numberOfLines={1}>
                {p.name}
              </Text>
              <View style={styles.cross}>
                <Icon name="x" size={12} color={INK} />
              </View>
            </ScalePressable>
          </Animated.View>
        ))}
      </View>
      <View style={styles.add}>
        <View style={styles.flex}>
          <Field label={g.t("setup.addPlayer")} placeholder={g.t("setup.addPlaceholder")} value={name} onChangeText={setName} maxLength={24} autoCapitalize="words" returnKeyType="done" submitBehavior="submit" onSubmitEditing={add} />
        </View>
        <Button label="" accessibilityLabel={g.t("setup.addPlayer")} icon="plus" height={52} style={styles.plus} disabled={!name.trim()} onPress={add} />
      </View>
      <KnownPlayers />
      {table.length > 2 ? (
        <>
          <Text variant="label">{i18n.t("night.teams.count")}</Text>
          <Stepper value={count} min={2} max={most} onChange={(next) => useTeams.setState({ count: next })} editable={false} decreaseLabel={i18n.t("night.teams.fewer")} increaseLabel={i18n.t("night.teams.more")} />
        </>
      ) : null}
      {table.length < 2 ? <Text>{i18n.t("night.teams.needTwo")}</Text> : null}
      <Button label={i18n.t("night.teams.draw")} icon="dice" height={ui.action} disabled={table.length < 2} onPress={() => draw(table.map((p) => p.name), count)} />
    </>
  );
}

type NameOf = { nameOf: (index: number) => string };

function Teams({ teams, ui, nameOf }: { teams: readonly string[][]; ui: GameUi } & NameOf) {
  const i18n = useT();
  const layout = useContentLayout();
  // A new draw is a new deal: every card comes again.
  const deal = useTeams((s) => s.at);
  const wide = (layout.innerWidth - 10) / 2;
  return (
    <>
      <View style={styles.grid}>
        {teams.map((team, i) => {
          const tones = teamTones(i);
          return (
            <Animated.View key={`${deal}-${i}`} entering={ZoomIn.delay(ui.calmMotion ? 0 : i * 110).duration(duration.pop).easing(easings.overshoot)} style={[styles.team, { width: ui.big ? "100%" : wide, backgroundColor: tones.wall }]}>
              <View style={[styles.teamBand, { backgroundColor: tones.band, borderBottomColor: tones.edge }]}>
                <Text variant="h2" color={INK} style={styles.teamName} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
                  {nameOf(i)}
                </Text>
              </View>
              <View style={styles.members}>
                {team.map((member, j) => (
                  <Animated.View key={member} entering={FadeIn.delay(ui.calmMotion ? 0 : 180 + i * 110 + j * 90).duration(duration.enter)}>
                    <Text variant={ui.big ? "h2" : "h3"} color={tones.band}>
                      {member}
                    </Text>
                  </Animated.View>
                ))}
              </View>
            </Animated.View>
          );
        })}
      </View>
      <Button
        label={i18n.t("night.teams.tournament")}
        icon="trophy"
        height={ui.action}
        onPress={() => {
          haptic.confirmed();
          useTeams.setState({ bracket: makeBracket(teams.length, mathRandom) });
        }}
      />
      <Button label={i18n.t("night.teams.again")} icon="x:refresh" variant="secondary" height={ui.secondary} onPress={() => draw(teams.flat(), teams.length)} />
    </>
  );
}

function Tournament({ teams, bracket, ui, nameOf }: { teams: readonly string[][]; bracket: Bracket; ui: GameUi } & NameOf) {
  const i18n = useT();
  const theme = useTheme();
  const now = nextMatch(bracket);
  const champion = championOf(bracket);
  // Opened again after the final, the crown is already there.
  const opened = useRef(champion);
  const win = (round: number, index: number, side: number) => {
    haptic.confirmed();
    useTeams.setState({ bracket: setWinner(bracket, round, index, side) });
  };
  const roundName = (round: number) => {
    const left = bracket.length - round;
    return i18n.t(left === 1 ? "night.teams.final" : left === 2 ? "night.teams.semi" : "night.teams.quarter");
  };
  const match = now ? bracket[now.round]![now.index]! : null;
  return (
    <>
      {champion !== null ? (
        <Winner key={champion} title={i18n.t("night.teams.winner", { team: nameOf(champion) })} sub={teams[champion]!.join(", ")} tones={teamTones(champion)} fresh={opened.current !== champion} />
      ) : null}
      {now && match ? (
        <Animated.View key={`${now.round}-${now.index}`} entering={FadeIn.duration(duration.enter)} style={styles.block}>
          <Text variant="label">{`${i18n.t("night.teams.playing")}, ${roundName(now.round).toLocaleLowerCase(i18n.locale)}`}</Text>
          <View style={styles.duel}>
            {[match.a!, match.b!].map((side) => {
              const tones = teamTones(side);
              return (
                <ScalePressable key={side} accessibilityRole="button" accessibilityLabel={i18n.t("night.teams.won", { team: nameOf(side) })} onPress={() => win(now.round, now.index, side)} style={[styles.corner, { minHeight: ui.big ? 176 : 148, backgroundColor: tones.wall }]}>
                  <Text variant="h3" color={tones.band} align="center">
                    {teams[side]!.join("\n")}
                  </Text>
                  <View style={[styles.cornerBand, { backgroundColor: tones.band, borderBottomColor: tones.edge }]}>
                    <Text variant="h2" color={INK} align="center" style={styles.teamName} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.6}>
                      {nameOf(side)}
                    </Text>
                    <Icon name="crown" size={20} color={INK} />
                  </View>
                </ScalePressable>
              );
            })}
          </View>
        </Animated.View>
      ) : null}
      {/* Two teams are one match, and it is already up there. Once played, the list is where a wrong tap is put right. */}
      {(teams.length === 2 && champion === null ? [] : bracket).map((matches, round) => (
        <View key={round} style={styles.block}>
          <Text variant="label">{roundName(round)}</Text>
          {matches.map((m, index) => (
            <View key={index} style={[styles.match, { backgroundColor: theme.surface }]}>
              {[m.a, m.b].map((side, k) =>
                m.bye && k === 1 ? (
                  <Text key={k} variant="small" style={styles.flex}>
                    {i18n.t("night.teams.through")}
                  </Text>
                ) : side === null ? (
                  <Text key={k} variant="small" style={styles.flex}>
                    {i18n.t("night.teams.waiting")}
                  </Text>
                ) : (
                  <ScalePressable
                    key={k}
                    disabled={m.bye || m.a === null || m.b === null}
                    accessibilityRole="button"
                    accessibilityState={{ selected: m.winner === side }}
                    accessibilityLabel={i18n.t("night.teams.won", { team: nameOf(side) })}
                    onPress={() => win(round, index, side)}
                    style={[styles.side, { backgroundColor: teamTones(side).band }, m.winner !== null && m.winner !== side ? styles.lost : null]}
                  >
                    <Text variant="h3" color={INK} style={styles.flex} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                      {nameOf(side)}
                    </Text>
                  </ScalePressable>
                ),
              )}
            </View>
          ))}
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  people: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  person: { width: 72, alignItems: "center", gap: 4 },
  cross: { position: "absolute", top: 0, right: 6, width: 20, height: 20, borderRadius: 10, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  add: { flexDirection: "row", alignItems: "flex-end", gap: 10 },
  plus: { width: 60, paddingHorizontal: 0 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  team: { borderRadius: radius.button, overflow: "hidden" },
  teamName: { fontSize: 20, lineHeight: 25 },
  teamBand: { paddingHorizontal: 12, paddingVertical: 12, borderBottomWidth: 5 },
  members: { padding: 14, gap: 6, minHeight: 72 },
  block: { gap: 10 },
  duel: { flexDirection: "row", gap: 10 },
  corner: { flex: 1, borderRadius: radius.sheet, overflow: "hidden", justifyContent: "space-between", gap: 12, paddingTop: 16 },
  cornerBand: { alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 12, borderBottomWidth: 6 },
  match: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: radius.button, padding: 8, minHeight: 60 },
  side: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6, borderRadius: radius.buttonSmall, paddingHorizontal: 10 },
  lost: { opacity: 0.4 },
});
