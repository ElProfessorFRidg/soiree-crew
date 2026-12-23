type Values = Record<string, string | number | undefined>;

const VOWEL_FIRST = /^[aeiouàâäáãéèêëíîïóôöõúùûüœæ]/i;
/** The words French shortens before a vowel. */
const SHORTENED = "de|que|jusque|lorsque|puisque|presque";
/** The article a name starts with, once "à" or "de" has swallowed it: "au Zinc", "des Quais". */
const MERGED: Record<string, string> = { "à le": "au", "à les": "aux", "de le": "du", "de les": "des" };

/**
 * A French text is written once, with the full word: "de {name}", "à {venue}". What comes next bends it:
 * "d'Ana", "qu'Inès", "au Zinc", "du Nouvel An". A silent h is left alone: "de Hugo" is right too.
 * Returns the text and the values to put in it, since a merged article leaves the name.
 */
export function frenchJoins<T extends Values>(template: string, values: T): { template: string; values: Values } {
  let filled: Values = values;
  const joined = template.replace(new RegExp(`(^|[^a-zà-ÿœæ])(à|${SHORTENED}) \\{(\\w+)\\}`, "gi"), (whole, before: string, word: string, key: string) => {
    const value = values[key];
    if (typeof value !== "string") return whole;
    const article = /^(les?) (?=\S)/i.exec(value);
    const merged = article ? MERGED[`${word} ${article[1]}`.toLowerCase()] : undefined;
    if (article && merged) {
      filled = { ...filled, [`${key}_bare`]: value.slice(article[0].length) };
      return `${before}${word[0] === word[0]!.toUpperCase() ? merged[0]!.toUpperCase() + merged.slice(1) : merged} {${key}_bare}`;
    }
    return word.toLowerCase() !== "à" && VOWEL_FIRST.test(value) ? `${before}${word.slice(0, -1)}'{${key}}` : whole;
  });
  return { template: joined, values: filled };
}
