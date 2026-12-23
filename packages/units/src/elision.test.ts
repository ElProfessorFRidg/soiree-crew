import { describe, expect, it } from "vitest";
import { elideFrench } from "./elision";

const fill = (text: string, values: Record<string, string | number>) => elideFrench(text, values).replace(/\{(\w+)\}/g, (_, k: string) => String(values[k]));

describe("French before a name", () => {
  it("elides before a vowel, accents and capitals included", () => {
    expect(fill("Anniv de {name} demain", { name: "Ana" })).toBe("Anniv d'Ana demain");
    expect(fill("De {name} à {to}", { name: "Élodie", to: "Ana" })).toBe("D'Élodie à Ana");
    expect(fill("On attend que {name} lance", { name: "Inès" })).toBe("On attend qu'Inès lance");
    expect(fill("(de {name})", { name: "Œdipe" })).toBe("(d'Œdipe)");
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
