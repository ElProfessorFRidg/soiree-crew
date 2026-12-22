import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./apps/mobile/src", import.meta.url)) } },
  test: {
    // By pattern, never file by file: a test left off a list is skipped without a word.
    include: ["packages/*/src/**/*.test.ts", "apps/*/src/**/*.test.ts", "tools/**/*.test.mjs"],
    // Server tests boot a PGlite database per test: slow on a loaded machine, so give them room.
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // Each server file runs its own PGlite instances: a few at a time keeps memory and boot times sane.
    maxWorkers: 4,
  },
});
