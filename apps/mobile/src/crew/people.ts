import type { Translator } from "@/i18n";

/** « Jade », « Jade et Malik », « Jade, Malik et 2 autres ». */
export function people(ids: readonly string[], nameOf: (id: string) => string, i18n: Translator): string {
  const names = ids.map(nameOf);
  if (names.length === 0) return i18n.t("feed.someone");
  if (names.length === 1) return names[0]!;
  if (names.length === 2) return i18n.t("feed.two", { a: names[0]!, b: names[1]! });
  return i18n.plural("feed.many", names.length - 2, { a: names[0]!, b: names[1]! });
}
