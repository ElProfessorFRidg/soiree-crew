import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { GAMES, type GameId } from "@crew/games";
import { breathRatio, countryRules, formatBacValue } from "@crew/units";
import { useGameT } from "@/games/i18n";
import { CRITERIA } from "@/server/placeData";
import { useTheme } from "@/theme";
import { favouriteLabel } from "@/drinks/favourite";
import { useT } from "@/i18n";
import { HeroTarget } from "@/motion/hero";
import { loyaltyTier } from "@/crew/loyalty";
import { haptic } from "@/motion/haptics";
import { ReportPanel } from "@/moderation/ReportPanel";
import { befriend, block, mute, unfriend, unmute } from "@/server/profileData";
import { useSession } from "@/server/session";
import { useAppStore } from "@/state/store";
import { Avatar, FacesShown } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { Panel, Segmented, Tag } from "@/ui/controls";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { showToast } from "@/ui/Toast";
import { ProfileLoadState } from "@/profile/ProfileLoadState";
import { useProfile } from "@/profile/useProfile";
import { formatClock, formatDate } from "@/i18n/format";
import { MemberCard } from "@/profile/MemberCard";
import { showFailure } from "@/server/errors";
import { confirmAction } from "@/ui/confirm";

type ViewAs = "me" | "stranger" | "friend" | "crew";
const GAMES_IDS = new Set<string>(GAMES.map((game) => game.id));

/** O-39, PROF-02, PROF-07: a profile as the server lets the viewer see it. */
export default function ProfileScreen() {
  const params = useLocalSearchParams<{ id?: string; as?: ViewAs }>();
  const i18n = useT();
  const g = useGameT();
  const theme = useTheme();
  const me = useSession((state) => state.session?.userId);
  const preferences = useAppStore((state) => state.preferences);
  const localDrinks = useAppStore((state) => state.drinks);
  const id = !params.id || params.id === "me" ? "me" : params.id;
  const mine = id === "me" || id === me;
  const [viewAs, setViewAs] = useState<ViewAs>(mine && params.as ? params.as : "me");
  const { profile, error, loading, connected, refresh: load } = useProfile(mine ? "me" : id, mine && viewAs !== "me" ? viewAs : undefined);
  const offline = showFailure(i18n);
  useEffect(() => { setViewAs(mine && params.as ? params.as : "me"); }, [id, mine, params.as]);
  if (!profile)
    return (
      <Screen back title={mine ? i18n.t("people.myProfile") : undefined} withToasts onRefresh={connected ? load : undefined}>
        <ProfileLoadState connected={connected} loading={loading} error={error} onRetry={load} />
        {!connected && mine ? <Button label={i18n.t("myStats.title")} variant="secondary" onPress={() => router.push("/my-stats")} /> : null}
      </Screen>
    );

  const s = profile.sections;
  const name = s.identity?.displayName ?? "";
  const ratio = breathRatio(countryRules(preferences.legalCountry));
  const date = (at: number) => formatDate(at, i18n, { day: "numeric", month: "long" });
  const titleLabel = (t: NonNullable<typeof s.titles>[number]) => (t.kind === "mayor" ? i18n.t("ranking.mayor", { venue: t.venueName ?? "" }) : i18n.t(`ranking.${t.kind}`));
  const empty = Object.keys(s).length === 0;
  // Nights split into crew and solo ones; a server without the split keeps the old line.
  const split = s.nights && typeof s.nights.withCrew === "number" && typeof s.nights.solo === "number" && s.nights.withCrew > 0 && s.nights.solo > 0 ? i18n.t("people.nightsSplit", { crew: s.nights.withCrew, solo: s.nights.solo }) : null;
  const nightsLine = s.nights
    ? [
        typeof s.nights.total === "number" ? i18n.plural("people.nightsTotal", s.nights.total) : null,
        split,
        !split && typeof s.nights.last30Days === "number" && s.nights.last30Days !== s.nights.total ? i18n.plural("people.nightsRecent", s.nights.last30Days) : null,
      ]
        .filter(Boolean)
        .join(", ")
    : "";
  const nightsRecentLine = split && s.nights && typeof s.nights.last30Days === "number" ? i18n.t("people.nightsLast30", { count: s.nights.last30Days }) : null;
  const gameName = (gameId: string) => (GAMES_IDS.has(gameId) ? g.t(`games.${gameId as GameId}.name`) : gameId);
  const whenLong = (at: number) => `${new Intl.DateTimeFormat(i18n.locale, { weekday: "long" }).format(new Date(at))} ${formatClock(at, i18n.language, preferences.hourCycle)}`;

  const friendButton = () => {
    if (mine) return null;
    const label =
      profile.friendship === "friends"
        ? i18n.t("people.removeFriend")
        : profile.friendship === "requested"
          ? i18n.t("people.requested")
          : profile.friendship === "incoming"
            ? i18n.t("people.accept")
            : i18n.t("people.addFriend");
    return (
      <Button
        label={label}
        icon={profile.friendship === "friends" ? undefined : "plus"}
        variant={profile.friendship === "friends" || profile.friendship === "requested" ? "outline" : "primary"}
        height={52}
        disabled={profile.friendship === "requested"}
        onPress={() => {
          haptic.select();
          const call = profile.friendship === "friends" ? unfriend(profile.userId) : befriend(profile.userId);
          void call.then(load).catch(offline);
        }}
      />
    );
  };

  return (
    <Screen back withToasts onRefresh={load}>
      {error ? <ProfileLoadState connected={connected} loading={false} error={error} onRetry={load} /> : null}
      <View style={styles.head}>
        <HeroTarget heroKey={`avatar:${profile.userId}`}>
          {/* Seen as someone else, my own face shows only if they would see it. */}
          <FacesShown.Provider value={viewAs === "me" || !!s.identity?.photoUrl}>
            <Avatar personId={profile.userId} name={name || "?"} size={72} />
          </FacesShown.Provider>
        </HeroTarget>
        <View style={styles.flex}>
          {name ? <Text variant="h1" accessibilityRole="header">{name}</Text> : null}
          {s.identity ? <Text variant="small">@{s.identity.username}</Text> : null}
          {profile.mutualFriends ? <Text variant="small">{i18n.plural("people.mutual", profile.mutualFriends)}</Text> : null}
          <View style={styles.tags}>
            {profile.relation.friend ? <Tag label={i18n.t("people.friends")} tone="ok" /> : null}
            {profile.cheat ? <Tag label={i18n.t("people.cheatTag")} tone="danger" icon="alert" /> : null}
          </View>
        </View>
      </View>
      {profile.cheat ? (
        <Panel tint="danger">
          <Text variant="small">
            {i18n.t("people.cheatLine", { venue: profile.cheat.venue, date: whenLong(profile.cheat.at) })}
            {profile.cheat.count > 1 ? ` ${i18n.plural("people.cheatRepeat", profile.cheat.count)}` : ""}
          </Text>
        </Panel>
      ) : null}
      {s.identity?.bio ? <Text>{s.identity.bio}</Text> : null}
      {s.identity?.country ? <Text variant="small">{s.identity.country}</Text> : null}

      {mine ? (
        <>
          <Text variant="label">{i18n.t("people.viewAs")}</Text>
          <Segmented<ViewAs>
            accessibilityLabel={i18n.t("people.viewAs")}
            value={viewAs}
            onChange={setViewAs}
            items={[
              { value: "me", label: i18n.t("people.asMe") },
              { value: "stranger", label: i18n.t("people.asStranger") },
              { value: "friend", label: i18n.t("people.asFriend") },
              { value: "crew", label: i18n.t("people.asCrew") },
            ]}
          />
          <Button label={i18n.t("people.edit")} icon="edit" variant="secondary" height={48} onPress={() => router.push("/edit-profile")} />
          <Button label={i18n.t("privacySummary.open")} icon="eye" variant="outline" height={48} onPress={() => router.push("/privacy-summary")} />
        </>
      ) : (
        <>
          {friendButton()}
          {/* COM-05: invite this person, and their crew, to one of my crew's parties. */}
          <Button
            label={i18n.t("people.inviteToParty")}
            icon="glass"
            variant="outline"
            height={48}
            onPress={() => router.push({ pathname: "/invite-to-party", params: { userId: profile.userId, name } })}
          />
        </>
      )}

      {empty ? <Text variant="small">{i18n.t("people.nothing")}</Text> : null}

      {s.crews?.length ? (
        <Panel>
          <Text variant="label">{i18n.t("people.crews")}</Text>
          {s.crews.map((crew) => (
            <Text key={crew.name}>
              {crew.name}, {i18n.plural("crew.members", crew.members)}
            </Text>
          ))}
        </Panel>
      ) : null}

      {s.titles?.length ? (
        <Panel>
          <Text variant="label">{i18n.t("people.titles")}</Text>
          <View style={styles.tags}>
            {s.titles.map((t, i) => (
              <Tag key={`${t.kind}-${i}`} label={titleLabel(t)} tone={t.kind === "mayor" ? "amber" : "neutral"} icon={t.kind === "mayor" ? "crown" : undefined} />
            ))}
          </View>
        </Panel>
      ) : null}

      {s.venues?.length ? (
        <Panel>
          <Text variant="label">{i18n.t("people.venues")}</Text>
          {s.venues.map((v) => (
            <View key={v.venueId} style={styles.venue}>
              <View style={styles.flex}>
                <Text variant="h3">{v.name}</Text>
                <Text variant="small">
                  {i18n.plural("people.visits", v.visits)}
                  {v.lastAt ? `, ${i18n.t("people.lastVisit", { date: date(v.lastAt) })}` : ""}
                </Text>
              </View>
              <View style={styles.venueTags}>
                {v.ruled ? <Tag label={i18n.t("people.ruled")} tone="amber" icon="crown" /> : null}
                {v.nights && loyaltyTier(v.nights) ? <Tag label={i18n.t(`loyalty.${loyaltyTier(v.nights)!}`)} icon="star" /> : null}
                {v.hidden ? <Tag label={i18n.t("people.hiddenTag")} /> : null}
              </View>
            </View>
          ))}
        </Panel>
      ) : null}

      {s.reviews?.length ? (
        // PROF-02: each review already filtered by its own audience (PROF-04) on the server.
        <Panel>
          <Text variant="label">{i18n.t("people.reviews")}</Text>
          {s.reviews.map((r) => (
            <View key={r.id} style={styles.review}>
              <View style={styles.venue}>
                <Text variant="h3" style={styles.flex} onPress={() => router.push({ pathname: "/place", params: { venueId: r.venueId } })}>
                  {r.place}
                </Text>
                {r.hidden ? <Tag label={i18n.t("people.hiddenTag")} /> : null}
                {r.audience && r.audience !== "public" ? <Tag label={i18n.t(`place.audience.${r.audience}`)} /> : null}
              </View>
              <Text variant="small">
                {CRITERIA.filter((c) => r.ratings?.[c])
                  .map((c) => `${i18n.t(`place.criteria.${c}`)} ${r.ratings[c]}/5`)
                  .join(", ")}
                {r.visitedAt ? `, ${date(r.visitedAt)}` : ""}
              </Text>
              {r.text ? <Text>{r.text}</Text> : null}
              {r.photos?.length ? (
                <View style={styles.photos}>
                  {r.photos.map((p) => (
                    <Image key={p.id} source={{ uri: p.url }} accessibilityLabel={i18n.t("place.reviewPhoto")} style={[styles.photo, { backgroundColor: theme.surfaceRaised }]} />
                  ))}
                </View>
              ) : null}
              {!mine ? <ReportPanel targetKind="review" targetId={r.id} compact /> : null}
            </View>
          ))}
        </Panel>
      ) : null}

      {s.drinks ? (
        <Panel>
          <Text variant="label">{i18n.t("people.drinks")}</Text>
          {/* PROF-03: any figure may be missing, hidden by its owner. */}
          {typeof s.drinks.total === "number" ? <Text>{i18n.plural("people.drinksTotal", s.drinks.total)}</Text> : null}
          {s.drinks.favourites?.length ? (
            <Text variant="small">
              {i18n.t("people.favourites", { list: s.drinks.favourites.map((f) => favouriteLabel(f.kind, mine && viewAs === "me", localDrinks, i18n)).join(", ") })}
            </Text>
          ) : null}
          {typeof s.drinks.usualFirstDrink === "number" ? (
            <Text variant="small">
              {i18n.t("people.usualFirst", { time: formatClock(new Date(2026, 0, 1, 12, s.drinks.usualFirstDrink).getTime(), i18n.language, preferences.hourCycle) })}
            </Text>
          ) : null}
          {typeof s.drinks.usualPacePerHour === "number" ? <Text variant="small">{i18n.t("people.usualPace", { value: i18n.number(s.drinks.usualPacePerHour, 1) })}</Text> : null}
          {/* N-13: the median end of their nights. */}
          {typeof s.drinks.usualLeaving === "number" ? (
            <Text variant="small">
              {i18n.t("people.usualLeaving", { time: formatClock(new Date(2026, 0, 1, 12, s.drinks.usualLeaving).getTime(), i18n.language, preferences.hourCycle) })}
            </Text>
          ) : null}
        </Panel>
      ) : null}

      {s.nights ? (
        <Panel>
          <Text variant="label">{i18n.t("people.nights")}</Text>
          {nightsLine ? <Text>{nightsLine}</Text> : null}
          {nightsRecentLine ? <Text variant="small">{nightsRecentLine}</Text> : null}
          {/* O-43: dated history, sent by the server only to friends, crew mates and me. */}
          {s.nights.history?.length ? (
            <>
              <Text variant="small">{i18n.t("people.nightHistory")}</Text>
              {s.nights.history.map((n) => (
                <Text key={n.at} variant="small">
                  {`${date(n.at)}, ${n.name || i18n.t("people.aNightOut")}${n.venues?.length ? ` · ${n.venues.join(", ")}` : ""}`}
                </Text>
              ))}
            </>
          ) : null}
        </Panel>
      ) : null}

      {s.records && (typeof s.records.highestBac === "number" || typeof s.records.biggestNight === "number") ? (
        // PROF-06: plain text, no colour, no animation, no badge.
        <Panel>
          <Text variant="label">{i18n.t("people.records")}</Text>
          {typeof s.records.highestBac === "number" ? (
            <Text>
              {i18n.t("people.highestBac", { value: `${formatBacValue(s.records.highestBac, preferences.bacUnit, ratio, i18n.locale)} ${i18n.t(`units.${preferences.bacUnit}`)}` })}
            </Text>
          ) : null}
          {typeof s.records.biggestNight === "number" ? <Text>{i18n.plural("people.biggestNight", s.records.biggestNight)}</Text> : null}
        </Panel>
      ) : null}

      {s.games && typeof s.games.wins === "number" && s.games.wins > 0 ? (
        // PROF-02, N-24: wins the server recorded at the end of games.
        <Panel>
          <Text variant="label">{i18n.t("people.games")}</Text>
          <Text>{i18n.plural("people.gameWins", s.games.wins)}</Text>
          {(s.games.byGame ?? []).map((g) => (
            <Text key={g.gameId} variant="small">
              {i18n.t("people.gameWinsLine", { game: gameName(g.gameId), count: i18n.number(g.wins) })}
            </Text>
          ))}
        </Panel>
      ) : null}

      {mine && viewAs === "me" ? <MemberCard /> : null}
      {mine ? <Text variant="small">{i18n.t("people.neverStrangers")}</Text> : null}

      {!mine ? (
        <Button
          label={profile.muted ? i18n.t("people.unmute") : i18n.t("people.mute")}
          variant="outline"
          height={44}
          onPress={() => void (profile.muted ? unmute(profile.userId) : mute(profile.userId)).then(load).catch(offline)}
        />
      ) : null}
      {!mine ? <ReportPanel targetKind="profile" targetId={profile.userId} /> : null}
      {!mine ? (
        <Button
          label={i18n.t("people.block")}
          variant="outline"
          height={44}
          onPress={() =>
            void confirmAction({ title: i18n.t("people.blockConfirm", { name }), confirmLabel: i18n.t("people.block"), cancelLabel: i18n.t("people.blockKeep") }).then((ok) => {
              if (!ok) return;
              void block(profile.userId)
                .then(() => {
                  showToast({ message: i18n.t("people.blocked", { name }) });
                  router.back();
                })
                .catch(offline);
            })
          }
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 16 },
  flex: { flex: 1 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  venue: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48 },
  venueTags: { alignItems: "flex-end", gap: 6 },
  review: { gap: 6, paddingVertical: 6 },
  photos: { flexDirection: "row", gap: 6 },
  photo: { width: 88, height: 88, borderRadius: 10 },
});
