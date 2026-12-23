import type { UiLanguage, UserPreferences } from "@crew/units";

const MINUTE_MS = 60_000;
const CLOCK_LOCALES: Record<UiLanguage, string> = { fr: "fr-FR", en: "en-GB", es: "es-ES", it: "it-IT", de: "de-DE", pt: "pt-PT", ru: "ru-RU" };

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** Clock time in the user's language and hour cycle: "22 h 47" in French, "10:47 PM" in English (h12). */
export function formatClock(at: number, language: UiLanguage, hourCycle: UserPreferences["hourCycle"]): string {
  const date = new Date(at);
  if (language === "fr" && hourCycle === "h23") {
    // Non-breaking: an hour cut in two at the end of a line reads as two numbers.
    return `${date.getHours()}\u00a0h\u00a0${pad(date.getMinutes())}`;
  }
  return new Intl.DateTimeFormat(CLOCK_LOCALES[language], {
    hour: "numeric",
    minute: "2-digit",
    hour12: hourCycle === "h12",
  }).format(date);
}

/** A calendar day in the user's words. French says "1er décembre", which the platform's formatter does not. */
export function formatDate(at: number | Date, i18n: { locale: string }, options: Intl.DateTimeFormatOptions): string {
  const text = new Intl.DateTimeFormat(i18n.locale, options).format(at);
  return i18n.locale.startsWith("fr") && options.month && options.month !== "numeric" && options.month !== "2-digit" ? text.replace(/(^|\s)1(?=\s)/, (_, before: string) => `${before}1er`) : text;
}

/** A monthly season as the server names it ("2026-12"), in words: "décembre 2026". */
export const seasonName = (season: string, i18n: { locale: string }): string =>
  /^\d{4}-\d{2}$/.test(season) ? new Intl.DateTimeFormat(i18n.locale, { month: "long", year: "numeric" }).format(new Date(`${season}-15T12:00:00`)) : season;

/** A day and its hour: "samedi 19 décembre, 21 h 00". */
export function formatDayTime(at: number, i18n: { locale: string; language: UiLanguage }, hourCycle: UserPreferences["hourCycle"] = "h23"): string {
  const day = formatDate(at, i18n, { weekday: "long", day: "numeric", month: "long" });
  return `${day}, ${formatClock(at, i18n.language, hourCycle)}`;
}

/** Rounded to the minute first, so 1 h 59.6 min reads "2 h 00", never "1 h 60". */
export function formatDuration(ms: number, language: UiLanguage): string {
  const totalMinutes = Math.max(0, Math.round(ms / MINUTE_MS));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (language === "ru") return hours === 0 ? `${minutes} мин` : `${hours} ч ${pad(minutes)}`;
  if (hours === 0) return `${minutes} min`;
  return language === "en" ? `${hours}h ${pad(minutes)}m` : `${hours} h ${pad(minutes)}`;
}

/** A round number of hours, as a choice: "3 h", never "3 h 00". */
export function formatHours(hours: number, language: UiLanguage): string {
  if (language === "ru") return `${hours}\u00a0ч`;
  return language === "en" ? `${hours}h` : `${hours}\u00a0h`;
}
