import { fillCard } from "@crew/games";
import { frenchJoins } from "@crew/units";

/** A card with its players' names in. The decks are French and English; only French bends "de" and "que". */
export const cardText = (text: string, names: { player?: string; other?: string }): string => fillCard(frenchJoins(text, names).template, names);
