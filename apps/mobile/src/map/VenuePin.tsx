import { StyleSheet, View } from "react-native";
import { avatarColor, palette } from "@crew/design-tokens";
import { CrownDrop, LivePulse, TakeoverWash } from "@/map/VenueMotion";
import { othersHere } from "@/map/whereTo";
import type { VenueSummary } from "@/server/venueData";
import { useTheme } from "@/theme";
import { Avatar } from "@/ui/Avatar";
import { Icon } from "@/ui/Icon";
import { ScalePressable } from "@/ui/Pressable";
import { Text } from "@/ui/Text";

/** A venue on the tile map: the boss's avatar and crown, or what kind of place it is. */
export function VenuePin({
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
  const others = othersHere(venue);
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
          <Icon name="crown" size={16} color={theme.amberText} />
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
          live={others > 0}
          color={theme.okText}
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
      {others > 0 ? (
        <View style={[styles.hereBadge, { backgroundColor: theme.ok }]}>
          <Text variant="tab" color={palette.accent.onAccent}>
            {others}
          </Text>
        </View>
      ) : null}
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  happyBadge: { position: "absolute", left: -6, top: 8, width: 18, height: 18, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  hereBadge: { position: "absolute", right: -8, top: 8, minWidth: 18, height: 18, borderRadius: 9, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
});
