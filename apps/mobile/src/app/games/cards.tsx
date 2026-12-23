import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { GAME_LEVELS, type GameLevel } from "@crew/games";
import { Field } from "@/crew/Field";
import { askRemoval } from "@/ui/removal";
import { CREW_CARD_KINDS, deleteCrewCard, refreshCrewCards, reviewCrewCard, useCrewCards, writeCrewCard, type CrewCardKind } from "@/games/crewCards";
import { useGameT } from "@/games/i18n";
import { haptic } from "@/motion/haptics";
import { ReportPanel } from "@/moderation/ReportPanel";
import { api } from "@/server/api";
import { useSession } from "@/server/session";
import { newId } from "@/state/store";
import { useTheme } from "@/theme";
import { Button } from "@/ui/Button";
import { Chip, Panel, Segmented } from "@/ui/controls";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { showToast } from "@/ui/Toast";
import { useT } from "@/i18n";
import { showFailure } from "@/server/errors";
import { useDefaultCrew } from "@/server/defaultCrew";
import { useDraft } from "@/state/drafts";

const NO_CARDS: never[] = [];

/** N-33: cards written by the crew, played once the admin approved them. */
export default function CrewCardsScreen() {
  const g = useGameT();
  const i18n = useT();
  const theme = useTheme();
  const me = useSession((state) => state.session?.userId);
  const crew = useDefaultCrew();
  const cards = useCrewCards((state) => (crew ? state.byCrew[crew.id] : undefined)) ?? NO_CARDS;
  const [kind, setKind] = useState<CrewCardKind>("neverEver");
  const [level, setLevel] = useState<GameLevel>("normal");
  // QOL-07: a crew card being written survives the app being killed.
  const [text, setText, clearText] = useDraft("crewCard");
  const [busy, setBusy] = useState(false);
  const [jokes, setJokes] = useState("");
  const [ideas, setIdeas] = useState<string[]>([]);
  const [suggesting, setSuggesting] = useState(false);
  const offline = showFailure(i18n);
  const isAdmin = crew?.role === "admin";

  const load = useCallback(() => {
    if (crew) void refreshCrewCards(crew.id).catch(() => undefined);
  }, [crew]);
  useFocusEffect(load);

  if (!crew) {
    return (
      <Screen back title={g.t("crewCards.title")}>
        <Text>{g.t("crewCards.needCrew")}</Text>
      </Screen>
    );
  }

  /** AI-03: suggestions from the crew's inside jokes; the admin keeps the good ones. */
  const suggest = () => {
    if (!crew) return;
    setSuggesting(true);
    void api<{ cards: string[] }>(`/v1/crews/${crew.id}/cards/suggest`, {
      method: "POST",
      body: { kind, level, language: g.language === "fr" ? "fr" : "en", jokes: jokes.trim() },
    })
      .then((res) => setIdeas(res.cards))
      .catch(() => showToast({ tone: "danger", message: g.t("crewCards.aiFailed") }))
      .finally(() => setSuggesting(false));
  };

  const send = () => {
    setBusy(true);
    void writeCrewCard(crew.id, { id: newId(), kind, level, text: text.trim() })
      .then((res) => {
        haptic.confirmed();
        clearText();
        showToast({ message: res.status === "approved" ? g.t("crewCards.added") : g.t("crewCards.waiting") });
        load();
      })
      .catch(offline)
      .finally(() => setBusy(false));
  };
  const pending = cards.filter((c) => c.status === "pending");
  const approved = cards.filter((c) => c.status === "approved");
  const kindLabel = (k: CrewCardKind) => g.t(`crewCards.kind.${k}`);

  return (
    <Screen back title={g.t("crewCards.title")} withToasts>
      <Text variant="label">{g.t("crewCards.game")}</Text>
      <View style={styles.chips}>
        {CREW_CARD_KINDS.map((k) => (
          <Chip key={k} label={kindLabel(k)} selected={k === kind} onPress={() => setKind(k)} />
        ))}
      </View>
      <Segmented<GameLevel>
        accessibilityLabel={g.t("crewCards.level")}
        value={level}
        items={GAME_LEVELS.map((l) => ({ value: l, label: g.t(`levels.${l}`) }))}
        onChange={setLevel}
      />
      <Field label={g.t("crewCards.text")} hint={g.t(`crewCards.hint.${kind}`)} value={text} onChangeText={setText} maxLength={220} multiline />
      <Button label={isAdmin ? g.t("crewCards.add") : g.t("crewCards.propose")} height={52} disabled={text.trim().length < 4} loading={busy} onPress={send} />

      {isAdmin && crew.aiAvailable ? (
        <Panel>
          <Text variant="label">{g.t("crewCards.aiTitle")}</Text>
          <Field label={g.t("crewCards.aiJokes")} hint={g.t("crewCards.aiHint")} value={jokes} onChangeText={setJokes} maxLength={600} multiline />
          <Button label={g.t("crewCards.aiSuggest")} variant="secondary" height={48} disabled={jokes.trim().length < 10} loading={suggesting} onPress={suggest} />
          {ideas.map((idea) => (
            <View key={idea} style={[styles.card, { borderTopColor: theme.line }]}>
              <Text>{idea}</Text>
              <Button
                label={g.t("crewCards.keep")}
                height={40}
                onPress={() =>
                  void writeCrewCard(crew.id, { id: newId(), kind, level, text: idea })
                    .then(() => {
                      setIdeas((list) => list.filter((x) => x !== idea));
                      load();
                    })
                    .catch(offline)
                }
              />
            </View>
          ))}
        </Panel>
      ) : null}

      {isAdmin && pending.length ? (
        <Panel>
          <Text variant="label">{g.t("crewCards.toReview")}</Text>
          {pending.map((c) => (
            <View key={c.id} style={[styles.card, { borderTopColor: theme.line }]}>
              <Text variant="small">{`${kindLabel(c.kind)}, ${g.t(`levels.${c.level}`)}`}</Text>
              <Text>{c.text}</Text>
              <View style={styles.row}>
                <Button label={g.t("crewCards.approve")} height={44} style={styles.flex} onPress={() => void reviewCrewCard(c.id, true).then(load).catch(offline)} />
                <Button label={g.t("crewCards.reject")} variant="outline" height={44} style={styles.flex} onPress={() => void reviewCrewCard(c.id, false).then(load).catch(offline)} />
              </View>
            </View>
          ))}
        </Panel>
      ) : null}

      {approved.length ? <Text variant="label">{g.plural("crewCards.inPlay", approved.length)}</Text> : <Text variant="small">{g.t("crewCards.none")}</Text>}
      {cards
        .filter((c) => c.status !== "pending" || !isAdmin)
        .map((c) => (
          <View key={c.id} style={[styles.card, { borderTopColor: theme.line }]}>
            <Text variant="small">
              {`${kindLabel(c.kind)}, ${g.t(`levels.${c.level}`)}`}
              {c.status === "pending" ? `, ${g.t("crewCards.pending")}` : c.status === "rejected" ? `, ${g.t("crewCards.rejected")}` : ""}
            </Text>
            <Text>{c.text}</Text>
            {c.authorId === me || isAdmin ? (
              <Button label={g.t("crewCards.remove")} variant="outline" height={40} onPress={() => void askRemoval(i18n, c.text).then((ok) => (ok ? deleteCrewCard(c.id).then(load).catch(offline) : undefined))} />
            ) : null}
            {/* COM-08, O-77: a card someone else wrote can go to the crew's admins. */}
            {c.authorId !== me ? <ReportPanel targetKind="card" targetId={c.id} compact /> : null}
          </View>
        ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  card: { gap: 6, paddingTop: 12, borderTopWidth: 1 },
  row: { flexDirection: "row", gap: 12 },
  flex: { flex: 1 },
});
