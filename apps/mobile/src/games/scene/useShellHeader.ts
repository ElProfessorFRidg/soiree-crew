import { useMemo } from "react";
import { useT } from "@/i18n";
import { useGameT } from "../i18n";
import { useQuickDrink } from "../ui/useQuickDrink";
import type { ShellActions } from "../ui/GameShell";
import type { SceneHeaderProps } from "./SceneHeader";
import { useEvent } from "./useEvent";

type Buttons = Pick<SceneHeaderProps, "onBack" | "onHelp" | "onPlayers" | "onDrink" | "home" | "labels">;

/** The buttons of the header, the same in every scene. They never change, so the header is painted once. */
export function useShellHeader(shell: ShellActions): Buttons {
  const g = useGameT();
  const i18n = useT();
  const addDrink = useQuickDrink();
  const onBack = useEvent(shell.back);
  const onHelp = useEvent(shell.showRules);
  const onPlayers = useEvent(shell.showPlayers);
  const onDrink = useEvent(addDrink);
  const onHome = useEvent(() => shell.goHome?.());
  const canGoHome = shell.goHome !== null;
  const home = useMemo(() => (canGoHome ? { label: g.t("shell.headHome"), onPress: onHome } : null), [canGoHome, g, onHome]);
  const labels = useMemo(() => ({ back: i18n.t("common.back"), help: g.t("shell.showRules"), players: g.t("shell.showPlayers"), drink: g.t("shell.addDrink") }), [i18n, g]);
  return { onBack, onHelp, onPlayers, onDrink, home, labels };
}
