import { describe, expect, it } from "vitest";
import { INGREDIENT_ABV, ingredientsOf, makeable, RECIPE_CATEGORIES, RECIPES, recipeAbv, servedMl, usefulNext, type IngredientId } from "./recipes";
import { barEn } from "./text/en";
import { barFr } from "./text/fr";

// O-66: the Bar's catalogue stays consistent with its two text files.

const catalogues = { fr: barFr, en: barEn } as const;
type RecipeText = { name: string; steps: readonly string[] };

describe("what I can make with what I have", () => {
  it("only answers with recipes that use some of it", () => {
    const have = new Set<IngredientId>(["vodka"]);
    for (const { recipe } of makeable(have)) expect(ingredientsOf(recipe), recipe.id).toContain("vodka");
  });
  it("does not ask for the slice on the rim", () => {
    const ready = makeable(new Set<IngredientId>(["vodka", "orangeJuice"])).filter((r) => !r.missing.length).map((r) => r.recipe.id);
    expect(ready).toContain("screwdriver");
  });
  it("takes a lime for its juice too", () => {
    const ready = makeable(new Set<IngredientId>(["lime", "whiteRum", "sugarSyrup"])).filter((r) => !r.missing.length);
    expect(ready.some((r) => ingredientsOf(r.recipe).includes("limeJuice"))).toBe(true);
    expect(usefulNext(new Set<IngredientId>(["lime"]), 20)).not.toContain("limeJuice");
  });
  it("asks first about what most recipes use, never about what everyone has", () => {
    const first = usefulNext(new Set(), 14);
    expect(first).toHaveLength(14);
    expect(first).toEqual(expect.arrayContaining(["vodka", "gin"]));
    for (const staple of ["ice", "salt", "sugar", "water"] as const) expect(first).not.toContain(staple);
  });
  it("then about what goes with it: each suggestion brings a recipe closer", () => {
    const have = new Set<IngredientId>(["gin"]);
    const next = usefulNext(have, 6);
    for (const id of next) expect(RECIPES.some((r) => ingredientsOf(r).includes("gin") && ingredientsOf(r).includes(id)), id).toBe(true);
    expect(makeable(new Set<IngredientId>(["gin", ...next])).filter((r) => r.missing.length === 0).length).toBeGreaterThan(3);
  });
});

describe("recipes", () => {
  it("has unique ids", () => {
    const ids = RECIPES.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("has at least 470 recipes", () => {
    expect(RECIPES.length).toBeGreaterThanOrEqual(470);
  });

  it("uses every category", () => {
    for (const category of RECIPE_CATEGORIES) expect(RECIPES.some((r) => r.category === category), category).toBe(true);
  });

  for (const [lang, text] of Object.entries(catalogues)) {
    const recipes = text.recipes as Record<string, RecipeText | undefined>;
    const ingredients = text.ingredients as Record<string, string | undefined>;

    it(`names every recipe in ${lang}, with 2 to 4 steps`, () => {
      for (const recipe of RECIPES) {
        const entry = recipes[recipe.id];
        expect(entry?.name, recipe.id).toBeTruthy();
        expect(entry?.steps.length ?? 0, recipe.id).toBeGreaterThanOrEqual(2);
        expect(entry?.steps.length ?? 0, recipe.id).toBeLessThanOrEqual(4);
      }
    });

    it(`names every ingredient in ${lang}`, () => {
      for (const id of Object.keys(INGREDIENT_ABV) as IngredientId[]) expect(ingredients[id], id).toBeTruthy();
    });
  }

  it("keeps alcohol-free recipes at zero", () => {
    for (const recipe of RECIPES.filter((r) => r.category === "zero")) expect(recipeAbv(recipe), recipe.id).toBe(0);
  });

  it("logs a glass with all the alcohol poured into it, ice melted", () => {
    for (const recipe of RECIPES) {
      const poured = recipe.ingredients.reduce((sum, i) => sum + (i.cl ?? 0) * 10 * INGREDIENT_ABV[i.id], 0);
      expect(Math.abs(servedMl(recipe) * recipeAbv(recipe) - poured), recipe.id).toBeLessThan(0.3);
    }
  });

  it("keeps every strength between 0 and 45%", () => {
    for (const recipe of RECIPES) {
      const abv = recipeAbv(recipe);
      expect(abv, recipe.id).toBeGreaterThanOrEqual(0);
      expect(abv, recipe.id).toBeLessThanOrEqual(0.45);
    }
  });
});
