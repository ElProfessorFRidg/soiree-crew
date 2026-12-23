import type { Translator } from "@/i18n";
import { confirmAction } from "./confirm";

const EXCERPT = 60;

/** The start of a text, cut between two words. */
export function excerpt(text: string, max = EXCERPT): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= max) return line;
  const cut = line.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(" ") > max / 2 ? cut.lastIndexOf(" ") : max)}...`;
}

/** Something someone wrote goes for good, for everyone: asked once, with the words in question. */
export function askRemoval(i18n: Translator, text: string): Promise<boolean> {
  return confirmAction({ title: i18n.t("common.removeConfirm", { text: excerpt(text) }), confirmLabel: i18n.t("common.remove"), cancelLabel: i18n.t("common.keep") });
}
