import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { formatMoney } from "@crew/money";
import { logWater } from "@/drinks/actions";
import { KeepGroup, useCanKeep } from "@/party/KeepGroup";
import { useT } from "@/i18n";
import { useCrewNames } from "@/crew/names";
import { formatClock } from "@/i18n/format";
import { haptic } from "@/motion/haptics";
import { fetchAlbum, type AlbumPhoto } from "@/photos/uploads";
import { fetchPool, fetchPools, type PoolDetail } from "@/server/moneyData";
import { fetchRecap, type Recap } from "@/server/recapData";
import { morningAccounts } from "@/recap/accounts";
import { Alibi } from "@/recap/Alibi";
import { useSession } from "@/server/session";
import { useAppStore } from "@/state/store";
import { useTheme } from "@/theme";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { Panel, Row } from "@/ui/controls";
import { Icon } from "@/ui/Icon";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";

/** Photos shown on the morning screen; the album has the rest. */
const MORNING_PHOTOS = 12;

/**
 * QOL-20: the morning after. Calm and low contrast on the night theme (PROMPT
 * asks for dark), the recap, the night's photos, who owes what, and a glass of water.
 */
export default function MorningScreen() {
  // Without an id: drinks logged on one's own, no party behind them. The screen is then calm and water, nothing it cannot know.
  const { id } = useLocalSearchParams<{ id?: string }>();
  const i18n = useT();
  const theme = useTheme();
  const me = useSession((state) => state.session?.userId);
  const preferences = useAppStore((state) => state.preferences);
  const [recap, setRecap] = useState<Recap | null>(null);
  const [pool, setPool] = useState<PoolDetail | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [waterDone, setWaterDone] = useState(false);
  const [photos, setPhotos] = useState<AlbumPhoto[]>([]);

  useEffect(() => {
    if (!id) return;
    void fetchAlbum(id)
      .then((list) => setPhotos([...list].sort((a, b) => a.at - b.at)))
      .catch(() => undefined);
  }, [id]);
  const crewName = useCrewNames(recap?.party.crewId);
  const canKeep = useCanKeep(id);

  const load = useCallback(() => {
    if (!id) return;
    setFailed(false);
    void fetchRecap(id)
      .then(async (data) => {
        setRecap(data);
        const { pools } = await fetchPools(data.party.crewId);
        const own = pools.find((p) => p.partyId === id);
        setPool(own ? await fetchPool(own.id) : null);
      })
      .catch(() => setFailed(true));
  }, [id]);
  useEffect(load, [load]);
  const accounts = morningAccounts(pool, me, failed);

  const now = Date.now();
  const day = new Intl.DateTimeFormat(i18n.locale, { weekday: "long" }).format(new Date(now));
  const money = (amount: number, currency: string) => formatMoney(amount, currency, i18n.locale);

  return (
    <Screen back title={i18n.t("morning.title")} withToasts>
      <Text variant="small">
        {day}, {formatClock(now, i18n.language, preferences.hourCycle)}
      </Text>
      <Text variant="h2" color={theme.textMuted}>
        {i18n.t(recap ? "morning.calm" : "morning.calmNoRecap")}
      </Text>

      {recap ? (
        <Row
          title={recap.party.name}
          subtitle={i18n.t("morning.summary", {
            present: `${i18n.number(recap.figures.participants)} ${i18n.plural("recap.present", recap.figures.participants)}`,
            drinks: `${i18n.number(recap.figures.drinks)} ${i18n.plural("recap.drinks", recap.figures.drinks)}`,
          })}
          leading={<Icon name="x:sparkle" color={theme.textMuted} />}
          trailing={<Icon name="chev" color={theme.textMuted} />}
          onPress={() => router.replace({ pathname: "/recap", params: { id } })}
          last
        />
      ) : null}

      {photos.length ? (
        <>
          <Text variant="label">{i18n.plural("morning.photos", photos.length)}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos}>
            {photos.slice(0, MORNING_PHOTOS).map((p) => (
              <Pressable
                key={p.id}
                accessibilityRole="imagebutton"
                accessibilityLabel={i18n.t("album.open")}
                onPress={() => router.push({ pathname: "/album", params: { partyId: id } })}
              >
                {/* Dimmed a little: the morning screen stays low contrast. */}
                <Image source={{ uri: p.url }} style={[styles.photo, { backgroundColor: theme.surfaceRaised }]} resizeMode="cover" />
              </Pressable>
            ))}
          </ScrollView>
          {photos.length >= 2 ? (
            <Button label={i18n.t("strip.open")} icon="x:film" variant="outline" height={44} onPress={() => router.push({ pathname: "/photo-strip", params: { partyId: id } })} />
          ) : null}
        </>
      ) : null}

      {!id || accounts.kind === "loading" || accounts.kind === "none" ? null : (
        <>
          <Text variant="label">{i18n.t("morning.accounts")}</Text>
          {accounts.kind === "failed" ? (
            <>
              <Text color={theme.textMuted}>{i18n.t("crew.offline")}</Text>
              <Button label={i18n.t("common.retry")} variant="outline" height={44} onPress={load} />
            </>
          ) : null}
          {accounts.kind === "allSquare" ? <Text color={theme.textMuted}>{i18n.t("morning.allSquare")}</Text> : null}
          {accounts.kind === "meSquare" ? <Text color={theme.textMuted}>{i18n.t("morning.youAreSquare")}</Text> : null}
          {accounts.kind === "debts"
            ? accounts.debts.map((debt) => (
                <View key={`${debt.otherId}-${debt.currency}`} style={[styles.debt, { borderBottomColor: theme.line }]}>
                  <Avatar personId={debt.otherId} name={crewName(debt.otherId, debt.name)} size={34} faded />
                  <Text style={styles.flex} color={theme.textMuted}>
                    {debt.iOwe
                      ? i18n.t("money.youPay", { to: crewName(debt.otherId, debt.name), amount: money(debt.amount, debt.currency) })
                      : i18n.t("money.paysYou", { from: crewName(debt.otherId, debt.name), amount: money(debt.amount, debt.currency) })}
                  </Text>
                </View>
              ))
            : null}
          {pool ? <Button label={i18n.t("morning.seePool")} variant="outline" height={44} onPress={() => router.push({ pathname: "/pool", params: { id: pool.pool.id } })} /> : null}
        </>
      )}

      {canKeep && id ? <KeepGroup partyId={id} /> : null}

      <Alibi names={(recap?.participants ?? []).filter((p) => p.userId !== me).map((p) => crewName(p.userId, p.name))} />

      <Panel tint="water">
        <View style={styles.water}>
          <Icon name="drop" color={theme.textMuted} />
          <Text style={styles.flex} color={theme.textMuted}>
            {i18n.t("morning.water")}
          </Text>
          <Button
            label={i18n.t("morning.waterDone")}
            variant="water"
            height={40}
            disabled={waterDone}
            onPress={() => {
              logWater();
              haptic.water();
              setWaterDone(true);
            }}
          />
        </View>
      </Panel>
      <Button label={i18n.t("morning.later")} variant="outline" height={44} onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  debt: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, borderBottomWidth: 1 },
  water: { flexDirection: "row", alignItems: "center", gap: 12 },
  photos: { gap: 8 },
  photo: { width: 96, height: 128, borderRadius: 10, opacity: 0.85 },
});
