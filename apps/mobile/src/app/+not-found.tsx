import { router } from "expo-router";
import { useT } from "@/i18n";
import { useLevelNow } from "@/state/levelNow";
import { size } from "@crew/design-tokens";
import { Button } from "@/ui/Button";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";

/** A link this version of the app does not know: an old one, a mistyped one, or one from a newer version. */
export default function NotFoundScreen() {
  const i18n = useT();
  const late = useLevelNow((s) => s.level) === 3;
  return (
    <Screen title={i18n.t("common.lostTitle")}>
      <Text>{i18n.t("common.lostBody")}</Text>
      <Button label={i18n.t("common.crashHome")} icon="home" height={late ? size.levelThreeTarget : 56} onPress={() => router.replace("/(tabs)")} />
    </Screen>
  );
}
