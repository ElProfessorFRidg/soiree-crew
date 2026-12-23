const VOWEL_FIRST = /^[aeiouàâäáãéèêëíîïóôöõúùûüœæ]/i;
/** The words French shortens before a vowel. */
const SHORTENED = "de|que|jusque|lorsque|puisque|presque";

/**
 * "de {name}" with Ana reads "d'Ana", "que {name}" reads "qu'Ana". The text is written once with the
 * full word; call this before the values go in. A silent h is left alone: "de Hugo" is right too.
 */
export function elideFrench(template: string, values: Record<string, string | number | undefined>): string {
  return template.replace(new RegExp(`(^|[^a-zà-ÿœæ])(${SHORTENED}) \\{(\\w+)\\}`, "gi"), (whole, before: string, word: string, key: string) => {
    const value = values[key];
    return typeof value === "string" && VOWEL_FIRST.test(value) ? `${before}${word.slice(0, -1)}'{${key}}` : whole;
  });
}
