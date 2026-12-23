import { createContext, useContext, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { avatarColor, palette } from "@crew/design-tokens";
import { useFaces } from "@/server/faces";
import { useSession } from "@/server/session";
import { useAppStore } from "@/state/store";
import { initials } from "./pure/initials";
import { Text } from "./Text";

export { initials };

/** False around an image that leaves the app: a crew mate showed their face to the crew, not to a story. */
export const FacesShown = createContext(true);

interface Props {
  personId: string;
  name: string;
  size?: number;
  /** Faded when the person is absent or home (DESIGN.md §4). */
  faded?: boolean;
  ring?: string;
}

/** The photo I may see of this person, mine from this phone. With "Économie de données" the others keep their initials. */
function useFace(personId: string): string | null {
  const allowed = useContext(FacesShown);
  const me = useSession((state) => state.session?.userId);
  const mine = useAppStore((state) => state.profilePhoto);
  const saver = useAppStore((state) => state.dataSaver);
  const face = useFaces((state) => state.byId[personId]);
  if (!allowed) return null;
  if (personId === me || personId === "me") return mine;
  return saver ? null : (face ?? null);
}

/** The person's photo when they show it, else initials on a colour that stays the same for them across the whole app. */
export function Avatar({ personId, name, size = 38, faded, ring }: Props) {
  const face = useFace(personId);
  const [failed, setFailed] = useState<string | null>(null);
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
        overflow: "hidden",
        borderWidth: ring ? 2 : 0,
        borderColor: ring ?? "transparent",
      }}
    >
      {/* The initials stay underneath: they show while the photo loads, or when it cannot. */}
      <Text variant="h3" color={palette.accent.onAccent} style={{ fontSize: Math.round(size * 0.37), lineHeight: Math.round(size * 0.45) }}>
        {initials(name)}
      </Text>
      {face && failed !== face ? <Image source={{ uri: face }} onError={() => setFailed(face)} accessibilityIgnoresInvertColors style={StyleSheet.absoluteFill} /> : null}
    </View>
  );
}
