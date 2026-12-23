import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { formatMoney } from "@crew/money";
import { useT } from "@/i18n";
import { currentFix } from "@/server/venueData";
import { fetchNearby, VIBE_TAGS, type NearbyPlace, type VibeTag } from "@/server/placeData";
import { distanceText } from "@/map/distance";
import { budgetSteps, localCurrency } from "@/map/whereTo";
import { useAppStore } from "@/state/store";
import { OpenSettingsButton } from "@/system/OpenSettingsButton";
import { useTheme } from "@/theme";
import { Chip, Row } from "@/ui/controls";
import { Icon } from "@/ui/Icon";
import { Screen } from "@/ui/Screen";
import { SkeletonRows } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { Button } from "@/ui/Button";
import { publicReads } from "@/ui/pure/readCache";
import { failureMessage } from "@/server/errors";

/** Closer than a phone can tell: "0 m" is standing in it. */
const HERE_M = 40;

/** COM-10: places around me, best first, filtered by price, door and vibe. */
export default function DiscoverScreen() {
  const i18n = useT();
  const theme = useTheme();
  const mine = useAppStore((state) => state.preferences.currency);
  const imperial = useAppStore((state) => state.preferences.unitSystem !== "metric");
  // Every place, before any filter: what a budget is compared with, and in which money.
  const [known, setKnown] = useState<{ pint: number | null; average: null; currency: string | null }[]>([]);
  const currency = localCurrency(known, mine);
  const [places, setPlaces] = useState<NearbyPlace[] | null>(null);
  const [failed, setFailed] = useState<"ask" | "blocked" | null>(null);
  const [networkFailed, setNetworkFailed] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [maxPint, setMaxPint] = useState<number | undefined>(undefined);
  const [strict, setStrict] = useState(false);
  const [tag, setTag] = useState<VibeTag | undefined>(undefined);
  const [openNow, setOpenNow] = useState(false);

  const latest = useRef(0);
  const load = useCallback(async () => {
    // Filters change faster than the answers come: only the last question counts.
    const turn = ++latest.current;
    setFailed(null);
    setNetworkFailed(false);
    setLoadError(null);
    const fix = await currentFix("nearby");
    if (turn !== latest.current) return;
    if (!fix.ok) {
      setFailed(fix.canAskAgain === false ? "blocked" : "ask");
      setPlaces([]);
      return;
    }
    const filtered = maxPint !== undefined || strict || tag !== undefined || openNow;
    const res = await fetchNearby(fix.fix.lat, fix.fix.lng, { currency, ...(maxPint ? { maxPint } : {}), strict, ...(tag ? { tag } : {}), openNow }).catch((error: unknown) => {
      if (turn === latest.current) setLoadError(error);
      return null;
    });
    if (turn !== latest.current) return;
    setNetworkFailed(res === null);
    setPlaces(res?.places ?? []);
    if (res && !filtered) setKnown(res.places.map((p) => ({ pint: p.pint, average: null, currency: p.pintCurrency ?? mine })));
  }, [maxPint, strict, tag, openNow, currency, mine]);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Screen back title={i18n.t("discover.title")} onRefresh={() => { publicReads.clear(); return load(); }}>
      <View style={styles.chips}>
        <Chip label={i18n.t("discover.openNow")} selected={openNow} onPress={() => setOpenNow(!openNow)} />
        {budgetSteps(known, currency).slice(0, 2).map((cap) => (
          <Chip
            key={cap}
            label={i18n.t("discover.pintUnder", { price: formatMoney(cap, currency, i18n.locale) })}
            selected={maxPint === cap}
            onPress={() => setMaxPint(maxPint === cap ? undefined : cap)}
          />
        ))}
        <Chip label={i18n.t("discover.strict")} selected={strict} onPress={() => setStrict(!strict)} />
      </View>
      <View style={styles.chips}>
        {VIBE_TAGS.map((t) => (
          <Chip key={t} label={i18n.t(`place.tags.${t}`)} selected={tag === t} onPress={() => setTag(tag === t ? undefined : t)} />
        ))}
      </View>
      {places === null ? <SkeletonRows /> : null}
      {failed ? <Text>{i18n.t("discover.noLocation")}</Text> : null}
      {failed === "blocked" ? <OpenSettingsButton /> : null}
      {networkFailed ? <><Text>{failureMessage(loadError, i18n)}</Text><Button label={i18n.t("common.retry")} onPress={() => void load()} /></> : null}
      {places && !failed && !networkFailed && places.length === 0 ? <Text>{i18n.t("discover.none")}</Text> : null}
      <View>
        {places?.map((p, index) => (
          <Row
            key={p.venueId}
            title={p.name}
            subtitle={[
              p.distanceM <= HERE_M ? i18n.t("whereTo.youAreHere") : distanceText(p.distanceM, imperial, i18n),
              p.openNow === true ? i18n.t("venue.hours.openNow") : p.openNow === false ? i18n.t("venue.hours.closedNow") : null,
              p.happyNow ? i18n.t("venue.hours.happyNow") : null,
              p.rating !== null ? i18n.t("discover.rating", { rating: i18n.number(p.rating, 1) }) : null,
              p.pint !== null ? i18n.t("discover.pint", { price: formatMoney(p.pint, p.pintCurrency ?? mine, i18n.locale) }) : null,
              p.strict ? i18n.t("discover.strictShort") : null,
            ]
              .filter(Boolean)
              .join(", ")}
            leading={<Icon name="pin" color={theme.textMuted} />}
            trailing={<Icon name="chev" color={theme.textMuted} />}
            onPress={() => router.push({ pathname: "/place", params: { venueId: p.venueId } })}
            last={index === places.length - 1}
          />
        ))}
      </View>
      <Text variant="small">{i18n.t("discover.note")}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
