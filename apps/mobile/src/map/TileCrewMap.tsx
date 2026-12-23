import { StyleSheet, View } from "react-native";
import { palette } from "@crew/design-tokens";
import { useT } from "@/i18n";
import { TileMap } from "@/map/TileMap";
import { VenuePin } from "@/map/VenuePin";
import type { CrewMapProps } from "@/map/crewMapProps";
import { Avatar } from "@/ui/Avatar";
import { ScalePressable } from "@/ui/Pressable";

export function TileCrewMap({ venues, friends, mine, selectedId, onSelect, onFriend, takeovers, still, ...map }: CrewMapProps) {
  const i18n = useT();
  return (
    <TileMap
      {...map}
      markers={[
        ...venues.map((venue) => ({
          id: venue.id,
          lat: venue.lat,
          lng: venue.lng,
          render: () => <VenuePin venue={venue} selected={venue.id === selectedId} onPress={() => onSelect(venue)} takeoverAt={takeovers[venue.id] ?? 0} still={still} />,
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
        ...friends.map((friend) => ({
          id: `friend-${friend.userId}`,
          lat: friend.lat,
          lng: friend.lng,
          render: () => (
            <ScalePressable accessibilityRole="button" accessibilityLabel={friend.name} onPress={() => onFriend(friend.userId)}>
              <Avatar personId={friend.userId} name={friend.name} size={34} ring={palette.accent.amber} />
            </ScalePressable>
          ),
        })),
      ]}
    />
  );
}

const styles = StyleSheet.create({
  // Fixed colours: the map under it is drawn in daylight colours in both themes.
  meHalo: { width: 48, height: 48, borderRadius: 24, backgroundColor: "rgba(20,96,214,0.28)", alignItems: "center", justifyContent: "center" },
  meDot: { width: 22, height: 22, borderRadius: 11, borderWidth: 3, backgroundColor: "#1460D6", borderColor: "#FFFFFF" },
});
