import * as Sharing from "expo-sharing";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { captureRef } from "react-native-view-shot";
import { radius } from "@crew/design-tokens";
import { useT, type Translator } from "@/i18n";
import { glassesText } from "@/drinks/display";
import { api } from "@/server/api";
import { useCrewData } from "@/server/crewData";
import { useVenueData } from "@/server/venueData";
import { useAppStore } from "@/state/store";
import { storyPeriods, type StoryChoice } from "@/stats/storyPeriod";
import { useTheme } from "@/theme";
import { Button } from "@/ui/Button";
import { Segmented } from "@/ui/controls";
import { Screen } from "@/ui/Screen";
import { Loading, useLoading } from "@/ui/Loading";
import { Numeral, Text } from "@/ui/Text";
import { showToast } from "@/ui/Toast";
import { useDefaultCrew } from "@/server/defaultCrew";
import { canShareImages } from "@/system/share";

interface Wrapped {
  period: "month" | "year";
  key: string;
  nights: number;
  parties: number;
  venuesVisited: number;
  /** Null without a clear favourite; `visits` are evenings, not check-ins. */
  topVenue: { name: string; visits: number } | null;
  regulars: { userId: string; name: string; nights: number }[] | null;
  homeSafe: number;
  busiestWeekday: number | null;
  biggestNight: { name: string; at: number; people: number } | null;
  quote: { text: string; saidBy: string | null; votes: number } | null;
  drinks?: number;
  water?: number;
}

function titleOf(w: Wrapped, crewName: string, i18n: Translator): string {
  const when =
    w.period === "year" ? w.key : new Intl.DateTimeFormat(i18n.locale, { month: "long", year: "numeric" }).format(new Date(`${w.key}-15T12:00:00`));
  return i18n.t("wrapped.heading", { crew: crewName, when });
}

/** N-15: the crew's month or year, one fact per card, and one image to share. */
export default function WrappedScreen() {
  const params = useLocalSearchParams<{ crewId?: string }>();
  const firstCrew = useDefaultCrew()?.id;
  const crewId = params.crewId ?? firstCrew;
  const i18n = useT();
  const theme = useTheme();
  const crew = useCrewData((state) => state.crews.find((c) => c.id === crewId));
  const venues = useVenueData((state) => (crewId ? state.byCrew[crewId]?.venues : undefined));
  const dayBoundaryHour = useAppStore((state) => state.preferences.dayBoundaryHour);
  const [{ periods, opensOn }] = useState(() => storyPeriods(Date.now(), dayBoundaryHour));
  const [choice, setChoice] = useState<StoryChoice>(opensOn);
  const [data, setData] = useState<Wrapped | null>(null);
  const [sharing, setSharing] = useState(false);
  const card = useRef<ComponentRef<typeof View>>(null);

  const { problem, follow } = useLoading();
  const load = useCallback(() => {
    setData(null);
    const picked = periods.find((p) => p.choice === choice);
    if (!crewId || !picked) return;
    let current = true;
    void follow(
      api<Wrapped>(`/v1/crews/${crewId}/wrapped?period=${picked.period}&key=${picked.key}`).then((next) => {
        if (current) setData(next);
      }),
      true,
    );
    return () => {
      current = false;
    };
    // The periods are made again at each render; the choice says which one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crewId, choice, follow]);
  useEffect(load, [load]);

  const share = async () => {
    if (!card.current) return;
    setSharing(true);
    try {
      const uri = await captureRef(card, { format: "png", quality: 1, result: Platform.OS === "web" ? "data-uri" : "tmpfile" });
      if (Platform.OS !== "web" && (await Sharing.isAvailableAsync())) await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle: i18n.t("wrapped.share") });
      else throw new Error("unavailable");
    } catch {
      showToast({ tone: "danger", message: i18n.t("recap.shareFailed") });
    } finally {
      setSharing(false);
    }
  };

  // "The HQ" is a bar the crew named, wherever it goes most.
  const topIsHq = venues?.some((v) => v.isHq && v.name === data?.topVenue?.name) ?? false;
  const weekday = (d: number) => new Intl.DateTimeFormat(i18n.locale, { weekday: "long" }).format(new Date(2026, 10, 1 + d));
  const fact = (value: string, label: string) => (
    <View style={styles.fact}>
      <Numeral size={44} color={theme.amberText}>
        {value}
      </Numeral>
      <Text variant="h3">{label}</Text>
    </View>
  );

  return (
    <Screen
      back
      title={i18n.t("wrapped.title")}
      withToasts
      footer={canShareImages && data && data.nights > 0 ? <Button label={i18n.t("wrapped.share")} icon="share" height={56} loading={sharing} onPress={() => void share()} /> : undefined}
    >
      <Segmented<StoryChoice>
        accessibilityLabel={i18n.t("wrapped.title")}
        value={choice}
        items={periods.map((p) => ({ value: p.choice, label: i18n.t(`wrapped.${p.choice}`) }))}
        onChange={setChoice}
      />
      {!crewId ? <Text>{i18n.t("bars.needCrew")}</Text> : null}
      {crewId && !data ? <Loading problem={problem} onRetry={load} /> : null}
      {data && data.nights === 0 ? <Text>{i18n.t("wrapped.empty")}</Text> : null}
      {data && data.nights > 0 ? (
        // The shared image: a 9:16 frame, everything that matters in it.
        <View ref={card} collapsable={false} style={[styles.story, { backgroundColor: theme.surface }]}>
          <Text variant="h2">{titleOf(data, crew?.name ?? "", i18n)}</Text>
          {fact(i18n.number(data.nights), i18n.plural("wrapped.nights", data.nights))}
          {data.topVenue ? fact(data.topVenue.name, i18n.plural(topIsHq ? "wrapped.topVenueHq" : "wrapped.topVenue", data.topVenue.visits)) : null}
          {data.regulars?.[0] ? fact(data.regulars[0].name, i18n.plural("wrapped.regular", data.regulars[0].nights)) : null}
          {data.biggestNight ? fact(i18n.number(data.biggestNight.people), i18n.t("wrapped.biggest", { name: data.biggestNight.name })) : null}
          {data.busiestWeekday ? <Text variant="h3">{i18n.t("wrapped.weekday", { day: weekday(data.busiestWeekday) })}</Text> : null}
          {data.homeSafe > 0 ? <Text>{i18n.plural("wrapped.homeSafe", data.homeSafe)}</Text> : null}
          {typeof data.water === "number" && typeof data.drinks === "number" && data.drinks > 0 ? (
            <Text>{glassesText(data.drinks, data.water, i18n)}</Text>
          ) : null}
          {data.quote ? (
            <View style={styles.quote}>
              <Text variant="h3">{i18n.t("wrapped.quote", { text: data.quote.text })}</Text>
              {data.quote.saidBy ? <Text variant="small">{data.quote.saidBy}</Text> : null}
            </View>
          ) : null}
          {data.venuesVisited > 0 ? <Text variant="small">{i18n.plural("wrapped.venues", data.venuesVisited)}</Text> : null}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  story: { borderRadius: radius.card, padding: 24, gap: 18 },
  fact: { gap: 2 },
  quote: { gap: 4 },
});
