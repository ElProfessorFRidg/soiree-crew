import { describe, expect, it } from "vitest";
import { frenchJoins } from "./elision";

const fill = (text: string, given: Record<string, string | number>) => {
  const { template, values } = frenchJoins(text, given);
  return template.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k]));
};

describe("French before a name", () => {
  it("elides before a vowel, accents and capitals included", () => {
    expect(fill("Anniv de {name} demain", { name: "Ana" })).toBe("Anniv d'Ana demain");
    expect(fill("De {name} à {to}", { name: "Élodie", to: "Ana" })).toBe("D'Élodie à Ana");
    expect(fill("On attend que {name} lance", { name: "Inès" })).toBe("On attend qu'Inès lance");
    expect(fill("(de {name})", { name: "Œdipe" })).toBe("(d'Œdipe)");
  });
  it("merges the article of a place or a party", () => {
    expect(fill("La pinte à {venue}, elle fait combien ?", { venue: "Le Zinc" })).toBe("La pinte au Zinc, elle fait combien ?");
    expect(fill("{count} du crew à {venue}", { count: 3, venue: "Les Quais" })).toBe("3 du crew aux Quais");
    expect(fill("Le récap de {party} et de {name}", { party: "Le Nouvel An", name: "Ana" })).toBe("Le récap du Nouvel An et d'Ana");
    expect(fill("À {venue}, {venue} ferme", { venue: "Le Zinc" })).toBe("Au Zinc, Le Zinc ferme");
    expect(fill("à {venue}, de {venue}", { venue: "La Cave" })).toBe("à La Cave, de La Cave");
    expect(fill("à {venue}", { venue: "L'Escale" })).toBe("à L'Escale");
    expect(fill("à {name} et {other}", { name: "Léa", other: "Lesly" })).toBe("à Léa et Lesly");
  });
  it("leaves everything else as written", () => {
    expect(fill("Anniv de {name}", { name: "Bob" })).toBe("Anniv de Bob");
    expect(fill("Photo de {name}", { name: "Yanis" })).toBe("Photo de Yanis");
    expect(fill("Surnom de {name}", { name: "Hugo" })).toBe("Surnom de Hugo");
    expect(fill("Plus que {minutes} min", { minutes: 8 })).toBe("Plus que 8 min");
    expect(fill("possède {name}", { name: "Ana" })).toBe("possède Ana");
    expect(fill("Merci à {name}", { name: "Ana" })).toBe("Merci à Ana");
  });
});
