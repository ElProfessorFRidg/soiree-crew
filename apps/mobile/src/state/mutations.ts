import type { Mutation, PendingMutation } from "@/sync/types";
import type { AppState } from "./store";

type Logged = Pick<AppState, "drinks" | "water" | "profile" | "preferences" | "manualLevel" | "customDrinks">;

/** What one write changes in the store. */
export function reduceMutation(state: Logged, mutation: Mutation): Partial<Logged> {
  switch (mutation.kind) {
    case "drink.add":
      return { drinks: [...state.drinks.filter((d) => d.id !== mutation.drink.id), mutation.drink] };
    case "drink.edit":
      return { drinks: state.drinks.map((d) => (d.id === mutation.drink.id ? mutation.drink : d)) };
    case "drink.remove":
      return { drinks: state.drinks.filter((d) => d.id !== mutation.drink.id) };
    case "water.add":
      return { water: [...state.water.filter((w) => w.id !== mutation.water.id), mutation.water] };
    case "water.remove":
      return { water: state.water.filter((w) => w.id !== mutation.water.id) };
    case "profile.set":
      return { profile: mutation.profile };
    case "preferences.set":
      return { preferences: { ...state.preferences, ...mutation.patch } };
    case "uiLevel.set":
      return { manualLevel: mutation.manual };
    case "customDrink.set":
      return { customDrinks: [...state.customDrinks.filter((d) => d.id !== mutation.drink.id), mutation.drink] };
    case "customDrink.remove":
      return { customDrinks: state.customDrinks.filter((d) => d.id !== mutation.drink.id) };
  }
}

/** Writes made before the saved state was read back go on top of it, in order, and join its queue. */
export function withEarlyWrites<T extends Logged & { outbox: PendingMutation[] }>(saved: T, early: readonly PendingMutation[]): T {
  const queued = new Set(saved.outbox.map((item) => item.id));
  return early
    .filter((item) => !queued.has(item.id))
    .reduce((state, item) => ({ ...state, ...reduceMutation(state, item.mutation), outbox: [...state.outbox, item] }), saved);
}
