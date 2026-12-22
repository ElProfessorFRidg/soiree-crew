import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";
import { avatarColor, duration, palette } from "@crew/design-tokens";
import { useT } from "@/i18n";
import { haptic } from "@/motion/haptics";
import { takeoversBetween, type BossSnapshot } from "@/motion/math/takeover";
import { CrownDrop, LivePulse, TakeoverWash } from "@/map/VenueMotion";
import { fitRegion, regionAround, TileMap, type LatLng } from "@/map/TileMap";
import { VenuePreview } from "@/map/VenuePreview";
import { useLevelNow } from "@/state/levelNow";
import { useCrewData, useLiveParty } from "@/server/crewData";
import { useSession } from "@/server/session";
import {
  currentFix,
  refreshVenues,
  useVenueData,
  type VenueSummary,
} from "@/server/venueData";
import { useTheme } from "@/theme";
import { Button, IconButton } from "@/ui/Button";
import { Chip, Panel, Row, Tag } from "@/ui/controls";
import { Icon } from "@/ui/Icon";
import { ScalePressable } from "@/ui/Pressable";
import { EmptyState } from "@/ui/EmptyState";
import { Screen } from "@/ui/Screen";
import { Skeleton } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { showToast } from "@/ui/Toast";
import {
  fetchFriendLocations,
  type FriendLocation,
} from "@/location/liveShare";
import { followMyPosition, setMyPosition, useMyPosition } from "@/location/myPosition";
import { useEco, useEcoInterval } from "@/power/eco";
import { Avatar } from "@/ui/Avatar";
import { OpenTags } from "@/venues/HoursPanel";
import { latestRequest } from "@/ui/pure/latestRequest";
import { useContentLayout } from "@/ui/layout";

type Filter = "all" | "friends" | "fog" | "open" | "happy";
const MAP_HEIGHT_RATIO = 0.46;

function VenuePin({
  venue,
  selected,
  onPress,
  takeoverAt,
  still,
}: {
  venue: VenueSummary;
  selected: boolean;
  onPress: () => void;
  takeoverAt: number;
  still: boolean;
}) {
  const theme = useTheme();
  const color = venue.bossId ? avatarColor(venue.bossId) : venue.explored ? theme.text : theme.surface;
  const size = selected ? 40 : 30;
  return (
    <ScalePressable
      accessibilityRole="button"
      accessibilityLabel={
        venue.bossName ? `${venue.name}, ${venue.bossName}` : venue.name
      }
      onPress={onPress}
      style={{ alignItems: "center" }}
    >
      {venue.bossId ? (
        <CrownDrop takeoverAt={takeoverAt} still={still}>
          <Icon name="crown" size={16} color={theme.amber} />
        </CrownDrop>
      ) : null}
      <View>
        {venue.bossId ? (
          <TakeoverWash
            takeoverAt={takeoverAt}
            color={color}
            size={size}
            still={still}
          />
        ) : null}
        <LivePulse
          live={venue.hereNow > 0}
          color={theme.ok}
          size={size}
          still={still}
        />
        {venue.bossId && venue.bossName ? (
          // TER-01: the boss's own avatar, in their colour across the app.
          <View style={{ opacity: venue.explored ? 1 : 0.45 }}>
            <Avatar
              personId={venue.bossId}
              name={venue.bossName}
              size={size}
              ring={selected ? theme.text : theme.bg}
            />
          </View>
        ) : (
          <View
            style={{
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: color,
              borderWidth: selected ? 3 : 2,
              // TER-08 fog of war: a venue never visited is an outline, still easy to find on the map.
              borderColor: selected ? theme.amber : venue.explored ? theme.bg : theme.textSoft,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon
              name={
                venue.kind === "club"
                  ? "star"
                  : venue.kind === "home"
                    ? "home"
                    : "glass"
              }
              size={selected ? 20 : 15}
              color={venue.explored ? theme.bg : theme.text}
            />
          </View>
        )}
        {venue.happyNow ? (
          <View style={[styles.happyBadge, { backgroundColor: theme.amber }]}>
            <Icon name="glass" size={11} color={palette.accent.onAccent} />
          </View>
        ) : null}
      </View>
      {venue.hereNow > 0 ? (
        <View style={[styles.hereBadge, { backgroundColor: theme.ok }]}>
          <Text variant="tab" color={palette.accent.onAccent}>
            {venue.hereNow}
          </Text>
        </View>
      ) : null}
    </ScalePressable>
  );
}

export default function BarsScreen() {
  const i18n = useT();
  const layout = useContentLayout();
  const { height } = layout;
  const session = useSession((state) => state.session);
  const crews = useCrewData((state) => state.crews);
  const [crewId, setCrewId] = useState<string | null>(crews[0]?.id ?? null);
  const data = useVenueData((state) =>
    crewId ? state.byCrew[crewId] : undefined,
  );
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Where the map was moved to. Null: it follows me, or shows the crew's venues without my position.
  const [region, setRegion] = useState<{ center: LatLng; zoom: number } | null>(
    null,
  );
  const mapHeight = Math.round(layout.split ? Math.max(400, Math.min(680, height * 0.68)) : height * MAP_HEIGHT_RATIO);
  const live = useLiveParty();
  const livePartyId =
    live && live.party.crewId === crewId ? live.party.id : null;
  const [friends, setFriends] = useState<FriendLocation[]>([]);
  // My own position, read while this map is on screen and only if it is already allowed.
  const mine = useMyPosition((state) => state.here);
  const positionSettled = useMyPosition((state) => state.settled);
  const eco = useEco((state) => state.eco);
  const [locating, setLocating] = useState(false);
  const theme = useTheme();
  const me = session?.userId;
  const pollMs = useEcoInterval(60_000);

  // N-07: friends who share their position tonight show on the map, refreshed every minute.
  useEffect(() => {
    setFriends([]);
    if (!livePartyId) {
      return;
    }
    const request = latestRequest(
      () => fetchFriendLocations(livePartyId),
      (list) => setFriends(list.filter((f) => f.userId !== me)),
    );
    const load = () => void request.load();
    load();
    const timer = setInterval(load, pollMs);
    return () => {
      request.dispose();
      clearInterval(timer);
    };
  }, [livePartyId, session, me, pollMs]);

  const showsMap = Boolean(session && crewId);
  useFocusEffect(
    useCallback(() => {
      if (!showsMap) return;
      let stop = followMyPosition({ slow: eco });
      // Back from the settings, where the permission may have changed, or from the background.
      const subscription = AppState.addEventListener("change", (next) => {
        stop();
        if (next === "active") stop = followMyPosition({ slow: eco });
      });
      return () => {
        subscription.remove();
        stop();
      };
    }, [showsMap, eco]),
  );

  const locate = async () => {
    if (mine) {
      haptic.select();
      setRegion(null);
      return;
    }
    setLocating(true);
    const result = await currentFix("nearby").finally(() => setLocating(false));
    if (!result.ok) {
      if (!result.declined) showToast({ message: i18n.t(result.failure === "denied" ? "journey.locDenied" : "addVenue.locationUnavailable"), durationMs: 8_000 });
      return;
    }
    haptic.confirmed();
    setMyPosition({ lat: result.fix.lat, lng: result.fix.lng });
    setRegion(null);
  };

  useEffect(() => {
    if (!crews.some((crew) => crew.id === crewId)) setCrewId(crews[0]?.id ?? null);
  }, [crews, crewId]);

  // Each crew has its own map extent and selection. Reusing the previous crew's viewport can
  // make the new crew's venues look missing until the map is manually moved a long way back.
  useEffect(() => {
    setSelectedId(null);
    setRegion(null);
  }, [crewId]);

  // MOT-09: while the map is on screen it follows the crew, so a crown changing hands shows up live.
  useFocusEffect(
    useCallback(() => {
      if (!crewId || !session) return;
      const load = () => void refreshVenues(crewId).catch(() => undefined);
      load();
      const timer = setInterval(load, pollMs);
      return () => clearInterval(timer);
    }, [crewId, session, pollMs]),
  );

  // MOT-09: a venue whose boss changed since the last load gets the takeover moment.
  const reduceMotion = useReducedMotion();
  const level = useLevelNow((state) => state.level);
  const still = reduceMotion || level >= 2;
  const lastBosses = useRef<{ crewId: string; venues: BossSnapshot[] } | null>(
    null,
  );
  const [takeovers, setTakeovers] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!crewId || !data) return;
    const snapshot = data.venues.map((v) => ({ id: v.id, bossId: v.bossId }));
    const previous =
      lastBosses.current?.crewId === crewId ? lastBosses.current.venues : null;
    lastBosses.current = { crewId, venues: snapshot };
    const changed = takeoversBetween(previous, snapshot);
    if (!changed.length) return;
    haptic.heavy();
    const at = Date.now();
    setTakeovers((current) => {
      const next = { ...current };
      for (const t of changed) next[t.venueId] = at;
      return next;
    });
  }, [crewId, data]);

  const venues = useMemo(() => {
    const all = data?.venues ?? [];
    if (filter === "friends") return all.filter((v) => v.hereNow > 0);
    if (filter === "fog")
      return all.filter((v) => !v.explored && v.kind !== "home");
    // TER-01: known to be open now, or in happy hour now, from the owner's or the crew's hours.
    if (filter === "open") return all.filter((v) => v.openNow === true);
    if (filter === "happy") return all.filter((v) => v.happyNow === true);
    return all;
  }, [data, filter]);
  const filterCounts = useMemo(() => {
    const all = data?.venues ?? [];
    return {
      all: all.length,
      friends: all.filter((venue) => venue.hereNow > 0).length,
      fog: all.filter((venue) => !venue.explored && venue.kind !== "home").length,
      open: all.filter((venue) => venue.openNow === true).length,
      happy: all.filter((venue) => venue.happyNow === true).length,
    } satisfies Record<Filter, number>;
  }, [data]);

  // A selected pin must always remain one of the pins on screen. This also closes the old
  // preview when a filter hides its venue.
  useEffect(() => {
    if (selectedId && !venues.some((venue) => venue.id === selectedId)) setSelectedId(null);
  }, [selectedId, venues]);

  const known = data?.venues;
  const opening = useMemo(
    () => (mine ? regionAround(mine, known ?? [], layout.mapWidth, mapHeight) : fitRegion(known ?? [], layout.mapWidth, mapHeight)),
    [mine, known, layout.mapWidth, mapHeight],
  );

  if (!session || !crews.length || !crewId) {
    return (
      <Screen title={i18n.t("bars.title")}>
        <EmptyState
          icon="pin"
          text={i18n.t("bars.needCrew")}
          action={{ label: i18n.t("bars.openCrew"), onPress: () => router.navigate("/(tabs)/crew") }}
        />
        <Button label={i18n.t("discover.title")} icon="search" variant="secondary" onPress={() => router.push("/discover")} />
        {!session ? <Button label={i18n.t("account.guestSignIn")} variant="outline" onPress={() => router.push({ pathname: "/settings", params: { section: "security" } })} /> : null}
      </Screen>
    );
  }

  const selected = venues.find((v) => v.id === selectedId) ?? null;
  const view = region ?? opening;
  const places: LatLng[] = [...venues, ...friends];
  const fitVisible = () => setRegion(fitRegion(mine ? [...places, mine] : places, layout.mapWidth, mapHeight));

  return (
    <Screen
      wide
      title={i18n.t("bars.title")}
      trailing={
        <View style={styles.headerButtons}>
          <IconButton
            icon="search"
            accessibilityLabel={i18n.t("discover.title")}
            onPress={() => router.push("/discover")}
          />
          <Button
            label={i18n.t("bars.leaderboard")}
            icon="trophy"
            variant="secondary"
            height={40}
            onPress={() =>
              router.push({ pathname: "/leaderboard", params: { crewId } })
            }
          />
        </View>
      }
    >
      {crews.length > 1 ? (
        <View style={styles.chips}>
          {crews.map((crew) => (
            <Chip
              key={crew.id}
              label={crew.name}
              selected={crew.id === crewId}
              onPress={() => setCrewId(crew.id)}
            />
          ))}
        </View>
      ) : null}

      <View style={[styles.workspace, { flexDirection: layout.split ? "row" : "column" }]}>
      <View style={[styles.mapColumn, layout.split ? { width: layout.mapWidth } : undefined]}>
      {!region && !positionSettled ? <Skeleton height={mapHeight} /> : (
      <TileMap
        center={view.center}
        zoom={view.zoom}
        height={mapHeight}
        onRegionChange={(center, zoom) => setRegion({ center, zoom })}
        accessibilityLabel={i18n.t("bars.mapA11y")}
        markers={[
          ...venues.map((venue) => ({
            id: venue.id,
            lat: venue.lat,
            lng: venue.lng,
            render: () => (
              <VenuePin
                venue={venue}
                selected={venue.id === selectedId}
                onPress={() => {
                  setSelectedId(venue.id);
                  // Bring the chosen pin away from the edge and close enough to read its context.
                  setRegion({ center: venue, zoom: Math.max(view.zoom, 15) });
                }}
                takeoverAt={takeovers[venue.id] ?? 0}
                still={still}
              />
            ),
          })),
          ...(mine
            ? [
                {
                  id: "me",
                  lat: mine.lat,
                  lng: mine.lng,
                  render: () => (
                    <View accessible accessibilityLabel={i18n.t("bars.myPosition")} style={styles.meHalo}>
                      <View style={styles.meDot} />
                    </View>
                  ),
                },
              ]
            : []),
          ...friends.map((f) => ({
            id: `friend-${f.userId}`,
            lat: f.lat,
            lng: f.lng,
            render: () => (
              <ScalePressable
                accessibilityRole="button"
                accessibilityLabel={f.name}
                onPress={() => router.push({ pathname: "/profile", params: { id: f.userId } })}
              >
                <Avatar
                  personId={f.userId}
                  name={f.name}
                  size={34}
                  ring={palette.accent.amber}
                />
              </ScalePressable>
            ),
          })),
        ]}
      />
      )}

      <View style={styles.mapActions}>
        <Button
          label={i18n.t("bars.locateMe")}
          icon="pin"
          variant="secondary"
          height={48}
          loading={locating}
          style={styles.flex}
          onPress={() => void locate()}
        />
        {places.length ? (
          <Button
            label={i18n.t("bars.fitMap")}
            icon="filter"
            variant="secondary"
            height={48}
            style={styles.flex}
            onPress={fitVisible}
          />
        ) : null}
      </View>

      <View style={styles.chips}>
        {(
          [
            ["all", "bars.all"],
            ["open", "bars.openNow"],
            ["happy", "bars.happyHour"],
            ["friends", "bars.friendsHere"],
            ["fog", "bars.toConquer"],
          ] as const
        ).map(([value, key]) => (
          <Chip
            key={value}
            label={`${i18n.t(key)} · ${filterCounts[value]}`}
            selected={filter === value}
            onPress={() => setFilter(value)}
          />
        ))}
      </View>

      </View>
      <View style={[styles.detailColumn, layout.split ? styles.flex : undefined]}>
      {selected ? (
        <Animated.View
          key={selected.id}
          entering={FadeIn.duration(duration.enter)}
        >
          <Panel>
            <View style={styles.headerButtons}><Text variant="h2" style={styles.flex}>{selected.name}</Text><IconButton icon="x" accessibilityLabel={i18n.t("common.close")} onPress={() => setSelectedId(null)} /></View>
            {selected.address ? <Text variant="small">{selected.address}</Text> : null}
            <View style={styles.tags}>
              {selected.bossName ? (
                <Tag
                  label={i18n.t("bars.boss", { name: selected.bossName })}
                  tone="amber"
                  icon="crown"
                />
              ) : (
                <Tag label={i18n.t("bars.noBoss")} />
              )}
              {!selected.explored ? <Tag label={i18n.t("bars.fog")} /> : null}
              {selected.hereNow > 0 ? (
                <Tag
                  label={i18n.plural("bars.hereNow", selected.hereNow)}
                  tone="ok"
                />
              ) : null}
              <OpenTags
                openNow={selected.openNow ?? null}
                happyNow={selected.happyNow ?? false}
              />
            </View>
            <Text variant="small">
              {i18n.plural("bars.myPoints", selected.myPoints)}
            </Text>
            <VenuePreview venueId={selected.id} />
            <View style={styles.actions}>
              <Button
                label={i18n.t("bars.checkIn")}
                icon="pin"
                height={52}
                style={styles.flex}
                onPress={() =>
                  router.push({
                    pathname: "/checkin",
                    params: { venueId: selected.id, crewId },
                  })
                }
              />
              <Button
                label={i18n.t("bars.open")}
                variant="secondary"
                height={52}
                style={styles.flex}
                onPress={() =>
                  router.push({
                    pathname: "/venue",
                    params: { id: selected.id },
                  })
                }
              />
            </View>
          </Panel>
        </Animated.View>
      ) : !data?.venues.length ? (
        <Text>{i18n.t("bars.empty")}</Text>
      ) : venues.length === 0 && (filter === "open" || filter === "happy") ? (
        <Text variant="small">{i18n.t("bars.noHours")}</Text>
      ) : venues.length === 0 && filter === "friends" ? (
        <Text variant="small">{i18n.t("bars.noFriendsHere")}</Text>
      ) : venues.length === 0 && filter === "fog" ? (
        <Text variant="small">{i18n.t("bars.noConquests")}</Text>
      ) : null}

      {!selected && venues.length > 0 ? (
        <Panel>
          <Text variant="h2">{i18n.t("bars.title")}</Text>
          {venues.map((venue, index) => <Row key={venue.id} title={venue.name} subtitle={venue.address || i18n.plural("bars.myPoints", venue.myPoints)} last={index === venues.length - 1}
            leading={<Icon name="pin" color={theme.amber} />} trailing={<Icon name="chev" color={theme.textMuted} />}
            onPress={() => { setSelectedId(venue.id); setRegion({ center: venue, zoom: Math.max(view.zoom, 15) }); }} />)}
        </Panel>
      ) : null}

      {/* N-11: "Where to?" from here too, not only during a party. */}
      <Button
        label={i18n.t("whereTo.open")}
        icon="dice"
        variant="secondary"
        height={48}
        onPress={() =>
          router.push({
            pathname: "/where-to",
            params: livePartyId ? { id: livePartyId, crewId } : { crewId },
          })
        }
      />

      <Button
        label={i18n.t("bars.addHere")}
        icon="plus"
        variant="outline"
        height={48}
        onPress={() =>
          router.push({ pathname: "/add-venue", params: { crewId } })
        }
      />
      </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  workspace: { gap: 24, alignItems: "stretch" },
  mapColumn: { gap: 16, minWidth: 0 },
  detailColumn: { gap: 16, minWidth: 0 },
  headerButtons: { flexDirection: "row", alignItems: "center", gap: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  actions: { flexDirection: "row", gap: 10 },
  mapActions: { flexDirection: "row", gap: 10 },
  flex: { flex: 1 },
  // Fixed colours: the map under it is drawn in daylight colours in both themes.
  meHalo: { width: 48, height: 48, borderRadius: 24, backgroundColor: "rgba(20,96,214,0.28)", alignItems: "center", justifyContent: "center" },
  meDot: { width: 22, height: 22, borderRadius: 11, borderWidth: 3, backgroundColor: "#1460D6", borderColor: "#FFFFFF" },
  happyBadge: {
    position: "absolute",
    left: -6,
    top: 8,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  hereBadge: {
    position: "absolute",
    right: -8,
    top: 8,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
});
