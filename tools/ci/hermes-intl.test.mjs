import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

// The tests and the web preview run on V8, which has all of Intl. The phones run Hermes, where calling
// one of these throws and takes the screen down. A guarded lookup (ui/RelativeTime.tsx) does not match.
const MISSING = /new Intl\.(?:ListFormat|PluralRules|RelativeTimeFormat|Segmenter|DisplayNames|DurationFormat|Locale)\b/;
const ROOTS = ["../../apps/mobile/src", "../../packages"].map((path) => fileURLToPath(new URL(path, import.meta.url)));

const sources = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" || entry.name === "dist" ? [] : sources(path);
    return /\.tsx?$/.test(entry.name) && !entry.name.includes(".test.") ? [path] : [];
  });

it("calls nothing of Intl that the phones do not have", () => {
  const files = ROOTS.flatMap(sources);
  expect(files.length).toBeGreaterThan(300);
  expect(files.filter((file) => MISSING.test(readFileSync(file, "utf8")))).toEqual([]);
});
