import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SHOWCASE } from "./altstore-source.mjs";
import { addressOf, importGraph, iosScreens, MAX_CHANGED, paramsFor, planRepository, planScreens, requiredParams, resolveImport, routeOf } from "./plan-screens.mjs";
import { BASE, EXCLUDED, NEXT_MORNING, ON_ITS_OWN, SITUATIONS, STATES } from "./screen-scenes.mjs";

const APP = "apps/mobile/src/app/";
const file = (route) => `${APP}${route === "/" ? "index" : route.slice(1)}.tsx`;
/** Every screen the tables name, empty, plus the files of the test. */
const app = (more = {}) => new Map(Object.entries({
  ...Object.fromEntries([...BASE, ...SITUATIONS.flatMap((group) => group.routes)].map((route) => [file(route), ""])),
  ...Object.fromEntries(Object.entries(more).map(([path, source]) => [path.startsWith("/") ? file(path) : `apps/mobile/src/${path}`, source])),
}));
const change = (path, lines = 30, added = false) => ({ path: path.startsWith("/") ? file(path) : `apps/mobile/src/${path}`, lines, added });
const changed = (plan) => plan.scenes.filter((scene) => scene.kind === "changed");
const routes = (plan) => changed(plan).map((scene) => scene.route);

describe("imports", () => {
  const files = new Map([["apps/mobile/src/map/Map.tsx", ""], ["apps/mobile/src/map/Map.ios.tsx", ""], ["apps/mobile/src/ui/index.ts", ""], ["packages/units/src/index.ts", ""], ["packages/units/src/bac.ts", ""]]);

  it("finds the app's files, the shared packages and the iPhone version of a file", () => {
    const from = "apps/mobile/src/app/bars.tsx";
    expect(resolveImport(from, "@/map/Map", files)).toEqual(["apps/mobile/src/map/Map.tsx", "apps/mobile/src/map/Map.ios.tsx"]);
    expect(resolveImport(from, "../ui", files)).toEqual(["apps/mobile/src/ui/index.ts"]);
    expect(resolveImport(from, "@crew/units", files)).toEqual(["packages/units/src/index.ts"]);
    expect(resolveImport(from, "@crew/units/bac", files)).toEqual(["packages/units/src/bac.ts"]);
    expect(resolveImport(from, "react", files)).toEqual([]);
  });

  it("follows what runs, not types or comments", () => {
    const source = `import type { A } from "./type";\n// import x from "./comment";\nimport {\n  b,\n  type C,\n} from "./many";\nexport * from "./again";\nimport "./effect";\nconst lazy = () => import("./lazy");\nrequire("./picture.png");`;
    const names = ["type", "comment", "many", "again", "effect", "lazy"].map((name) => [`${APP}${name}.tsx`, ""]);
    const graph = importGraph(new Map([[`${APP}a.tsx`, source], ...names, [`${APP}picture.png`, ""]]));
    expect(graph.get(`${APP}a.tsx`).map((path) => path.slice(APP.length)).sort()).toEqual(["again.tsx", "effect.tsx", "lazy.tsx", "many.tsx", "picture.png"]);
  });
});

describe("routes", () => {
  it("reads them from the file names, without groups and layouts", () => {
    expect(["(tabs)/index.tsx", "(tabs)/bars.tsx", "games/index.tsx", "chat/[id].tsx", "_layout.tsx", "(tabs)/_layout.tsx", "+not-found.tsx", "helper.ts"].map((name) => routeOf(APP + name)))
      .toEqual(["/", "/bars", "/games", "/chat/[id]", null, null, null, null]);
    expect(routeOf("apps/mobile/src/ui/Button.tsx")).toBeNull();
  });

  it("finds what a screen cannot open without", () => {
    expect(requiredParams("/live", "useLocalSearchParams<{ id: string; tab?: string }>()")).toEqual(["id"]);
    expect(requiredParams("/live", "type Params = { id: string };\nuseLocalSearchParams<Params>()")).toEqual(["id"]);
    expect(paramsFor("/round", "useLocalSearchParams<{ partyId: string }>()")).toEqual({ params: { partyId: "$partyId" }, missing: null });
    expect(paramsFor("/ticket", "useLocalSearchParams<{ seat: string }>()").missing).toBe("seat");
    expect(addressOf("/games/[gameId]", { gameId: "neverEver", level: "a b" })).toBe("/games/neverEver?level=a+b");
  });
});

describe("the plan", () => {
  it("always keeps the main screens and the situations, even with nothing to compare", () => {
    const { scenes, skipped } = planScreens({ files: app(), changes: [] });
    expect(changed({ scenes })).toEqual([]);
    expect(skipped).toEqual([]);
    for (const route of BASE) expect(scenes.map((scene) => scene.route)).toContain(route);
    for (const { state, routes: wanted } of SITUATIONS) for (const route of wanted) expect(scenes).toContainEqual(expect.objectContaining({ state, route }));
  });

  it("puts a new screen first, then a screen whose own file changed, then what it uses", () => {
    const files = app({ "/fresh": "", "/edited": "", "/user": 'import "@/part";', "/other": 'import "@/part";', "part.tsx": "" });
    const plan = planScreens({ files, changes: [change("part.tsx", 500), change("/edited", 4), change("/fresh", 3, true)] });
    expect(routes(plan)).toEqual(["/fresh", "/edited", "/other", "/user"]);
    expect(changed(plan).map((scene) => scene.reason)).toEqual(["new screen", "edited.tsx changed", "uses part.tsx", "uses part.tsx"]);
  });

  it("ignores a file that every screen uses and names it apart", () => {
    const names = Array.from({ length: 12 }, (_, i) => `/screen${i}`);
    const files = app({ ...Object.fromEntries(names.map((name) => [name, 'import "@/theme";'])), "theme.ts": "", "/one": 'import "@/One";', "One.tsx": "" });
    const plan = planScreens({ files, changes: [change("theme.ts", 900), change("One.tsx", 10)] });
    expect(routes(plan)).toEqual(["/one"]);
    expect(plan.everywhere).toEqual(["apps/mobile/src/theme.ts"]);
  });

  it("takes at most its number of screens and says which ones it left out", () => {
    const names = Array.from({ length: MAX_CHANGED + 2 }, (_, i) => `/screen${i}`);
    const plan = planScreens({ files: app(Object.fromEntries(names.map((name) => [name, ""]))), changes: [...names.map((name) => change(name)), change("/bars", 1)] });
    // A main screen is pictured anyway, so it does not take a place.
    expect(changed(plan)).toHaveLength(MAX_CHANGED + 1);
    expect(plan.skipped.map(({ reason }) => reason)).toEqual([expect.stringContaining("over the limit"), expect.stringContaining("over the limit")]);
  });

  it("skips, with the reason, what must not or cannot be pictured", () => {
    const files = app({ "/operator": "", "/ticket": "useLocalSearchParams<{ seat: string }>()" });
    const plan = planScreens({ files, changes: [change("/operator"), change("/ticket")] });
    expect(routes(plan)).toEqual([]);
    expect(plan.skipped).toEqual([{ route: "/operator", reason: `${EXCLUDED["/operator"]} (operator.tsx changed)` }, { route: "/ticket", reason: expect.stringContaining('needs "seat"') }]);
  });

  it("tells the games apart, though they share one route", () => {
    const files = app({
      "/games/play/[gameId]": 'import { GAMES } from "@/games/play";',
      "games/play/index.ts": 'import { Wheel } from "./Wheel";\nimport { Fuse } from "./Fuse";\nexport const GAMES = {\n  wheel: Wheel,\n  fuse: Fuse,\n};',
      "games/play/Wheel.tsx": "",
      "games/play/Fuse.tsx": "",
    });
    const plan = planScreens({ files, changes: [change("games/play/Fuse.tsx")] });
    expect(changed(plan)).toMatchObject([{ route: "/games/play/[gameId]", params: { gameId: "fuse" }, name: "games-play-fuse", reason: "uses Fuse.tsx" }]);
  });
});

describe("the iOS job", () => {
  const files = app({ "/bar": "", "/sos": "", "/new-party": "", "/wrapped": "", "/recipe": "useLocalSearchParams<{ id: string }>()" });

  it("gets the changed screens that work without an account, the store's marked", () => {
    const changes = ["/bar", "/recipe", "/sos", "/new-party", "/bars", "/settings"].map((route) => change(route));
    expect(iosScreens(planScreens({ files, changes })).sort()).toEqual(["new.bar=/bar", "new.bars=/bars", "new.recipe=/recipe?id=mojito", "sos=/sos"]);
  });

  it("does not call a touch-up new", () => {
    expect(iosScreens(planScreens({ files, changes: [change("/bar", 5), change("/bars", 5)] }))).toEqual(["bar=/bar"]);
  });

  it("never puts settings or safety forward", () => {
    const marked = Object.entries(ON_ITS_OWN).filter(([, { store }]) => store).map(([route]) => route);
    for (const route of marked) expect(route).not.toMatch(/settings|privacy|sos|warning|limits|health|account|profile|estimate|report|home|me$/);
    for (const route of Object.keys(ON_ITS_OWN)) expect(EXCLUDED).not.toHaveProperty([route]);
    expect(SHOWCASE).toContain("bars");
  });

  it("pictures the same main screens, in the same order, as the table", () => {
    const workflow = readFileSync(new URL("../../.github/workflows/build.yml", import.meta.url), "utf8");
    expect(/for route in (\/ [^;]+); do/.exec(workflow)?.[1].split(" ")).toEqual(BASE);
  });
});

it("has a caption for every situation and plans the real app the same way twice", () => {
  for (const state of [...SITUATIONS.map((group) => group.state), ...NEXT_MORNING]) expect(STATES).toHaveProperty([state]);
  const root = fileURLToPath(new URL("../..", import.meta.url));
  const plan = planRepository(root);
  expect(planRepository(root)).toEqual(plan);
  // Every screen the tables name still exists, and opens with what the seed gives.
  expect(plan.skipped.filter(({ reason }) => /no such screen|does not give/.test(reason))).toEqual([]);
  for (const route of BASE) expect(plan.scenes.map((scene) => scene.route)).toContain(route);
});
