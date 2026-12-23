import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const src = fileURLToPath(new URL("../../apps/mobile/src", import.meta.url));
const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !e.name.includes(".test.") ? [join(dir, e.name)] : []));

test("a screen about one thing is never opened without its id", () => {
  // A screen that reads a parameter it cannot do without opens blank when it is missing.
  const needy = readdirSync(join(src, "app"))
    .filter((name) => name.endsWith(".tsx") && /useLocalSearchParams<\{ \w+: /.test(readFileSync(join(src, "app", name), "utf8")))
    .map((name) => name.replace(".tsx", ""));
  expect(needy).toContain("round");
  const bare = new RegExp(`router\\.(?:push|replace|navigate)\\("/(?:live|${needy.join("|")})"`);
  expect(files(src).filter((file) => bare.test(readFileSync(file, "utf8")))).toEqual([]);
});
