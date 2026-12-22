import { View } from "react-native";
import { avatarColor, palette } from "@crew/design-tokens";
import { initials } from "./pure/initials";
import { Text } from "./Text";

export { initials };

interface Props {
  personId: string;
  name: string;
  size?: number;
  /** Faded when the person is absent or home (DESIGN.md §4). */
  faded?: boolean;
  ring?: string;
}

/** Initials on a colour that stays the same for a person across the whole app. */
export function Avatar({ personId, name, size = 38, faded, ring }: Props) {
  return (
    <View
      accessible={false}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: avatarColor(personId),
        alignItems: "center",
        justifyContent: "center",
        opacity: faded ? 0.4 : 1,
        borderWidth: ring ? 2 : 0,
        borderColor: ring ?? "transparent",
      }}
    >
      <Text variant="h3" color={palette.accent.onAccent} style={{ fontSize: Math.round(size * 0.37), lineHeight: Math.round(size * 0.45) }}>
        {initials(name)}
      </Text>
    </View>
  );
}
