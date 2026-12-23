import type { Translator } from "@/i18n";

/** How far a place is, in the units of the settings. */
export function distanceText(m: number, imperial: boolean, i18n: Translator): string {
  if (imperial) return i18n.t("whereTo.miles", { n: i18n.number(m / 1609.344, 1) });
  return m < 1000 ? i18n.t("whereTo.meters", { n: i18n.number(Math.round(m / 10) * 10) }) : i18n.t("whereTo.kilometers", { n: i18n.number(m / 1000, 1) });
}
