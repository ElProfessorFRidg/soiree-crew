import { logDrink } from "@/drinks/actions";
import { pourNow } from "@/drinks/pourNow";
import { offerUndo } from "@/drinks/undoToast";
import { useT } from "@/i18n";
import { useAppStore } from "@/state/store";

/**
 * O-32: logs "same again" for the phone's owner without leaving the game, with the usual undo toast.
 * One tap, never pauses a game timer. Game penalties never come through here.
 */
export function useQuickDrink(): () => void {
  const i18n = useT();
  const hourCycle = useAppStore((s) => s.preferences.hourCycle);
  return () => {
    const drink = logDrink(pourNow(), Date.now());
    if (drink) offerUndo(drink, i18n, hourCycle);
  };
}
