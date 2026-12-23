import type { UiLanguage } from "./preferences";

const AND: Record<UiLanguage, string> = { fr: "et", en: "and", es: "y", it: "e", de: "und", pt: "e", ru: "и" };

/** Spanish says "e" before an i sound: "Ana e Inés", but "agua y hielo". */
const SPANISH_I = /^(?:[ií]|h[ií](?![aeo]))/i;

/**
 * "Jade, Malik et Lou". Hermes on iOS has no Intl.ListFormat: calling it there throws and takes the
 * whole screen down, so the app joins names itself, the same way on every platform.
 */
export function joinNames(names: readonly string[], language: UiLanguage): string {
  const last = names[names.length - 1] ?? "";
  if (names.length < 2) return last;
  const and = language === "es" && SPANISH_I.test(last) ? "e" : AND[language];
  return `${names.slice(0, -1).join(", ")} ${and} ${last}`;
}
