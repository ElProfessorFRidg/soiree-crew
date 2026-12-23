import { useEffect } from "react";
import { Image, StyleSheet, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { duration, radius } from "@crew/design-tokens";
import { joinNames } from "@crew/units";
import { eveningOf } from "@/drinks/evening";
import { useT } from "@/i18n";
import { easings } from "@/motion/easing";
import { haptic } from "@/motion/haptics";
import { isLiveForMe, useCrewData } from "@/server/crewData";
import { useRestore } from "@/server/restore";
import { useAppStore } from "@/state/store";
import { useTheme } from "@/theme";
import { Avatar } from "@/ui/Avatar";
import { Panel, Row } from "@/ui/controls";
import { Icon } from "@/ui/Icon";
import { SkeletonRows } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";

/** Evenings with something logged, water included: the figure is about nights, never about glasses. */
function useNights(): number {
  const drinks = useAppStore((state) => state.drinks);
  const water = useAppStore((state) => state.water);
  const boundary = useAppStore((state) => state.preferences.dayBoundaryHour);
  const night = eveningOf(drinks, boundary);
  return new Set([...drinks.map((d) => d.consumedAt), ...water.map((w) => w.at)].map(night)).size;
}

/**
 * O-01: an account that existed before this phone. It shows what came back and asks nothing: photo,
 * consent, weight and privacy choices are the account's. `onOpen` leaves the arrival for a screen.
 */
export function BackStep({ name, personId, onOpen }: { name: string; personId: string; onOpen: (route: "/health-consent" | "/chat/backup") => void }) {
  const i18n = useT();
  const theme = useTheme();
  const state = useRestore((restore) => restore.state);
  const photo = useAppStore((store) => store.profilePhoto);
  const profile = useAppStore((store) => store.profile);
  const crews = useCrewData((data) => data.crews);
  const party = useCrewData((data) => data.parties.find((p) => isLiveForMe(p, Date.now())));
  const nights = useNights();
  const chev = <Icon name="chev" color={theme.textMuted} />;
  useEffect(() => {
    if (state === "done") haptic.confirmed();
  }, [state]);
  return (
    <>
      <View style={styles.head}>
        {photo ? (
          <Image source={{ uri: photo }} style={[styles.photo, { borderColor: theme.amber }]} accessibilityIgnoresInvertColors />
        ) : (
          <Avatar personId={personId} name={name || "?"} size={72} ring={theme.amber} />
        )}
        <Text variant="h1" style={styles.flex}>
          {i18n.t("onboarding.back.title", { name })}
        </Text>
      </View>
      {state === "running" ? <SkeletonRows rows={3} /> : null}
      {state === "failed" ? <Text>{i18n.t("onboarding.back.offline")}</Text> : null}
      {state === "done" ? (
        <Animated.View entering={FadeIn.duration(duration.enter).easing(easings.out)}>
          <Panel>
            {party ? <Row title={party.name} subtitle={i18n.t("onboarding.back.now")} leading={<Icon name="glass" color={theme.amberText} />} /> : null}
            {crews.length ? (
              <Row
                title={i18n.plural("onboarding.back.crews", crews.length)}
                subtitle={joinNames(crews.map((crew) => crew.name), i18n.language)}
                leading={<Icon name="users" color={theme.textMuted} />}
              />
            ) : null}
            {nights ? <Row title={i18n.plural("onboarding.back.nights", nights)} leading={<Icon name="moon" color={theme.textMuted} />} /> : null}
            {profile ? null : (
              <Row title={i18n.t("firstRun.noEstimateTitle")} leading={<Icon name="shield" color={theme.textMuted} />} trailing={chev} onPress={() => onOpen("/health-consent")} />
            )}
            {crews.length ? <Row title={i18n.t("onboarding.back.chats")} leading={<Icon name="chat" color={theme.textMuted} />} trailing={chev} onPress={() => onOpen("/chat/backup")} last /> : null}
          </Panel>
        </Animated.View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { flexDirection: "row", alignItems: "center", gap: 14 },
  photo: { width: 72, height: 72, borderRadius: radius.pill, borderWidth: 2 },
});
