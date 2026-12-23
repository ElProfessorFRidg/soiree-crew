import { fillCard } from "@crew/games";
import { elideFrench } from "@crew/units";

/** A card with its players' names in. The decks are French and English; only French shortens "de" and "que". */
export const cardText = (text: string, names: { player?: string; other?: string }): string => fillCard(elideFrench(text, names), names);
