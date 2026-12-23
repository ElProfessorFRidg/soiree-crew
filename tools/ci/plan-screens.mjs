// Chooses the screens CI photographs: the ones a change touches first, then the usual ones (docs/ALTSTORE.md).
// It follows the app's imports from every screen to the changed files. No network, same answer for the same commits.
//
//   node tools/ci/plan-screens.mjs [git base]          the plan, as JSON
//   node tools/ci/plan-screens.mjs --ios [git base]    ios_screens=<name>=<route> ..., for the iOS job
//
// Without a base, it compares with the commit where the branch left origin/main.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { basename, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { BASE, DEFAULT_STATE, EXCLUDED, ON_ITS_OWN, PARAMS, SEEDED, SITUATIONS, STATE_OF } from "./screen-scenes.mjs";

const SRC = "apps/mobile/src/";
const APP = `${SRC}app/`;
/** The game screens, one component per game behind a single route. */
const GAME_ROUTE = "/games/play/[gameId]";
const GAME_REGISTRY = `${SRC}games/play/index.ts`;
/** Changed screens beyond the ones pictured every time, at most. */
export const MAX_CHANGED = 8;
/** A file that more screens than this use (translations, theme, store) says nothing about any one of them. */
const SHARED = 8;
/** Below this score a change hardly shows on the screen: a few lines of logic that other screens use too. */
const FAINT = 0.5;
/** Changed lines of drawing code from which a screen is news for the store, not a touch-up. */
const NEWS = 20;

const CODE = /\.[jt]sx?$/;
const ENDINGS = ["", ".ts", ".tsx", ".js", ".jsx", ".json"];
const PLATFORMS = ["", ".ios", ".android", ".native", ".web"];

/** Every file an import can mean: the platform versions of a file count together. */
export function resolveImport(from, spec, files) {
  let target;
  if (spec.startsWith("@/")) target = SRC + spec.slice(2);
  else if (spec.startsWith(".")) target = posix.join(posix.dirname(from), spec);
  else {
    const [, name, inner] = /^@crew\/([\w-]+)(?:\/(.+))?$/.exec(spec) ?? [];
    if (!name) return [];
    target = `packages/${name}/src/${inner ?? "index"}`;
  }
  const found = [target, `${target}/index`].flatMap((path) => PLATFORMS.flatMap((os) => ENDINGS.map((end) => path + os + end)));
  return [...new Set(found)].filter((path) => files.has(path));
}

const IMPORTS = [
  /\b(?:import|export)\s+(?!type\b)(?:[\w*{}\s,$]+?\s+from\s*)?["']([^"'\n]+)["']/g,
  /\b(?:import|require)\s*\(\s*["']([^"'\n]+)["']/g,
];

/** `files` maps each path to its source. Types vanish at build time, so `import type` is no link. */
export function importGraph(files) {
  const graph = new Map();
  for (const [path, source] of files) {
    if (!CODE.test(path)) continue;
    const code = source.replace(/^\s*\/\/.*$/gm, "");
    const specs = IMPORTS.flatMap((pattern) => [...code.matchAll(pattern)].map((match) => match[1]));
    graph.set(path, [...new Set(specs.flatMap((spec) => resolveImport(path, spec, files)))]);
  }
  return graph;
}

function reach(graph, start, without) {
  const seen = new Set([start]);
  for (const path of seen) for (const next of graph.get(path) ?? []) if (next !== without) seen.add(next);
  return seen;
}

/** "apps/mobile/src/app/(tabs)/bars.tsx" is "/bars"; layouts are not screens. */
export function routeOf(path) {
  if (!path.startsWith(APP) || !/\.tsx$/.test(path) || /(^|\/)[_+][^/]*$/.test(path)) return null;
  const parts = path.slice(APP.length, -".tsx".length).split("/").filter((part) => !/^\(.*\)$/.test(part));
  if (parts.at(-1) === "index") parts.pop();
  const route = `/${parts.join("/")}`;
  // The route ends up on a command line: anything unusual is left out.
  return /^\/[\w\-/[\]]*$/.test(route) ? route : null;
}

/** The parameters a screen cannot do without: its [segments] and the ones its type does not mark with "?". */
export function requiredParams(route, source) {
  const names = [...route.matchAll(/\[(\w+)\]/g)].map((match) => match[1]);
  const typed = /useLocalSearchParams<\s*(?:\{([^}]*)\}|(\w+))/.exec(source);
  const body = typed?.[1] ?? (typed?.[2] ? new RegExp(`(?:type|interface)\\s+${typed[2]}\\s*=?\\s*\\{([^}]*)\\}`).exec(source)?.[1] : "") ?? "";
  for (const field of body.split(/[;,\n]/)) {
    const [, name, optional] = /^\s*(\w+)(\?)?\s*:/.exec(field) ?? [];
    if (name && !optional && !names.includes(name)) names.push(name);
  }
  return names;
}

/** Fills them from the table, else from a seeded id of the same name. `missing` names the first one nobody gives. */
export function paramsFor(route, source) {
  const params = {};
  for (const name of requiredParams(route, source)) {
    const value = PARAMS[route]?.[name] ?? (SEEDED.includes(name) ? `$${name}` : null);
    if (value === null) return { params, missing: name };
    params[name] = value;
  }
  return { params, missing: null };
}

/** "/games/hall" is "games-hall" and "/" is "party", as in the iOS job. */
export const nameOf = (route, params = {}) =>
  route.replace(/\[(\w+)\]/g, (_, key) => params[key] ?? key).split("/").filter(Boolean).join("-") || "party";

/** Every screen, with the files behind it. A game counts as a screen of its own. */
export function screensOf(files, graph) {
  const screens = [];
  for (const [path, source] of files) {
    const route = routeOf(path);
    if (route === null) continue;
    const own = { route, file: path, source };
    if (route !== GAME_ROUTE || !files.has(GAME_REGISTRY)) {
      screens.push({ ...own, uses: reach(graph, path) });
      continue;
    }
    const shell = reach(graph, path, GAME_REGISTRY);
    const registry = files.get(GAME_REGISTRY);
    const taken = new Set();
    for (const [, gameId, component] of registry.matchAll(/^\s*(\w+):\s*(\w+),?\s*$/gm)) {
      const spec = new RegExp(`import\\s*\\{[^}]*\\b${component}\\b[^}]*\\}\\s*from\\s*["']([^"']+)["']`).exec(registry)?.[1];
      const file = spec && resolveImport(GAME_REGISTRY, spec, files)[0];
      if (!file || taken.has(file)) continue;
      taken.add(file);
      screens.push({ ...own, params: { gameId }, uses: new Set([...shell, ...reach(graph, file)]) });
    }
  }
  return screens.sort((a, b) => nameOf(a.route, a.params).localeCompare(nameOf(b.route, b.params), "en"));
}

const sentence = (list) => (list.length < 3 ? list.join(" and ") : `${list.slice(0, 2).join(", ")} and ${list.length - 2} more`);

/**
 * How much a change shows on each screen. A changed file counts for its size, shared between the screens that use
 * it, and half when it draws nothing. New screens come first, then the ones whose own files changed: the route, and
 * the components no other screen uses, since many routes only wrap one.
 */
export function rankScreens(screens, changes) {
  const users = new Map();
  for (const screen of screens) for (const path of screen.uses) users.set(path, (users.get(path) ?? 0) + 1);
  const ranked = [];
  for (const screen of screens) {
    const route = changes.find((change) => change.path === screen.file);
    const parts = changes
      .filter((change) => screen.uses.has(change.path) && (change === route || users.get(change.path) <= SHARED))
      .map((change) => {
        const drawn = change.path.endsWith(".tsx");
        const own = change === route || (drawn && users.get(change.path) === 1);
        return { ...change, drawn, own, weight: (Math.log2(1 + change.lines) * (drawn ? 1 : 0.5)) / (own ? 1 : users.get(change.path)) };
      })
      .sort((a, b) => b.weight - a.weight || a.path.localeCompare(b.path, "en"));
    const score = Math.round(parts.reduce((sum, part) => sum + part.weight, 0) * 1000) / 1000;
    if (score < FAINT) continue;
    const used = sentence(parts.filter((part) => part !== route && part.path !== screen.file).map(({ path }) => `${basename(path)}${path.includes(".ios.") ? " (iPhone only)" : ""}`));
    const reason = [route ? (route.added ? "new screen" : `${basename(screen.file)} changed`) : "", used ? `uses ${used}` : ""].filter(Boolean).join(", ");
    const news = Boolean(route?.added) || parts.reduce((sum, part) => sum + (part.drawn ? part.lines : 0), 0) >= NEWS;
    ranked.push({ ...screen, added: Boolean(route?.added), own: parts.some((part) => part.own), news, score, reason });
  }
  // Array.sort is stable: equal scores keep the alphabetical order of screensOf.
  return ranked.sort((a, b) => Number(b.added) - Number(a.added) || Number(b.own) - Number(a.own) || b.score - a.score);
}

export function planScreens({ files, changes, max = MAX_CHANGED }) {
  const graph = importGraph(files);
  const screens = screensOf(files, graph);
  const sourceOf = new Map(screens.map((screen) => [screen.route, screen.source]));
  const scenes = [];
  const skipped = [];
  const taken = new Set();
  const skip = (route, reason, more = {}) => void skipped.push({ route, ...more, reason });
  /** True when it made a new scene. */
  const add = (kind, route, reason, { params: chosen, state, needs, added = false, news = false } = {}) => {
    if (!sourceOf.has(route)) return skip(route, "no such screen any more");
    const { params, missing } = paramsFor(route, sourceOf.get(route));
    if (missing) return skip(route, `needs "${missing}", which the seed does not give (PARAMS in screen-scenes.mjs)`);
    const scene = { kind, route, params: { ...params, ...chosen }, state: state ?? STATE_OF[route] ?? DEFAULT_STATE, reason, added, news, ...(needs ? { needs } : {}) };
    const key = JSON.stringify([scene.state, route, scene.params]);
    if (taken.has(key)) return false;
    taken.add(key);
    scenes.push({ name: nameOf(route, scene.params), ...scene });
    return true;
  };

  const usual = new Set([...BASE, ...SITUATIONS.flatMap((group) => group.routes)]);
  let room = max;
  for (const { route, params, reason, added, news } of rankScreens(screens, changes)) {
    const asked = params ? { params } : {};
    const more = { params, added, news };
    if (EXCLUDED[route]) skip(route, `${EXCLUDED[route]} (${reason})`);
    // Pictured anyway: it moves to the front without using up the room.
    else if (usual.has(route)) add("changed", route, reason, more);
    else if (room === 0) skip(route, `over the limit of ${max} (${reason})`, asked);
    else if (add("changed", route, reason, more)) room -= 1;
  }
  for (const { state, routes, needs } of SITUATIONS) {
    for (const route of routes) add("situation", route, "a situation people meet", { state, needs });
  }
  for (const route of BASE) add("base", route, "main screen");

  const everywhere = changes.filter((change) => screens.filter((screen) => screen.uses.has(change.path)).length > SHARED).map((change) => change.path);
  return { scenes, skipped, everywhere };
}

/**
 * What the iOS job takes after the main screens, as names and routes. "new." before a name lets the AltStore source
 * show that picture first (with a dot: "/new-party" is a screen). Its simulator has no account, so only the screens
 * that stand on their own go there.
 */
export function iosScreens(plan) {
  return plan.scenes.flatMap(({ kind, name, route, params, added, news }) => {
    if (kind !== "changed" || Object.values(params).some((value) => value.startsWith("$"))) return [];
    const store = news && (ON_ITS_OWN[route]?.store ?? false);
    // A main screen already has its picture there: only the mark is missing.
    if (BASE.includes(route) ? !store : !ON_ITS_OWN[route] && !added) return [];
    return [`${store ? "new." : ""}${name}=${addressOf(route, params)}`];
  });
}

/** The address of a screen once its parameters are known. */
export function addressOf(route, params = {}) {
  const query = new URLSearchParams(Object.entries(params).filter(([key]) => !route.includes(`[${key}]`))).toString();
  return route.replace(/\[(\w+)\]/g, (_, key) => encodeURIComponent(params[key])) + (query ? `?${query}` : "");
}

const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

function readSources(root) {
  const files = new Map();
  const packages = readdirSync(resolve(root, "packages"));
  for (const folder of [SRC, ...packages.map((name) => `packages/${name}/src/`)]) {
    let entries = [];
    try {
      entries = readdirSync(resolve(root, folder), { recursive: true, withFileTypes: true });
    } catch {
      continue; // A folder of packages/ without sources.
    }
    for (const entry of entries) {
      if (!entry.isFile() || /\.test\.[jt]sx?$/.test(entry.name)) continue;
      const path = resolve(entry.parentPath, entry.name);
      files.set(posix.join(folder, path.slice(resolve(root, folder).length + 1).replaceAll("\\", "/")), CODE.test(entry.name) ? readFileSync(path, "utf8") : "");
    }
  }
  return new Map([...files].sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** The commit to compare with. A new branch, a forced push or a manual run may name none that exists here. */
function baseCommit(root, asked) {
  for (const read of [
    () => /[^0]/.test(asked ?? "") && git(root, "rev-parse", "--verify", `${asked}^{commit}`),
    () => git(root, "merge-base", "origin/main", "HEAD"),
    () => git(root, "rev-parse", "--verify", "HEAD^1"),
  ]) {
    try {
      const commit = (read() || "").trim();
      if (commit && commit !== git(root, "rev-parse", "HEAD").trim()) return commit;
    } catch {
      // Try the next one.
    }
  }
  return null;
}

export function changesSince(root, base) {
  const range = ["--no-renames", base, "HEAD", "--", "apps/mobile/src", "packages"];
  const added = new Set(git(root, "diff", "--name-only", "--diff-filter=A", ...range).split("\n"));
  return git(root, "diff", "--numstat", ...range).split("\n").filter(Boolean).map((line) => {
    const [plus, minus, path] = line.split("\t");
    // A picture or a font has no line count.
    return { path, lines: (Number(plus) || 0) + (Number(minus) || 0) || 1, added: added.has(path) };
  });
}

export function planRepository(root, asked) {
  const base = baseCommit(root, asked);
  return { base, ...planScreens({ files: readSources(root), changes: base ? changesSince(root, base) : [] }) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  const plan = planRepository(fileURLToPath(new URL("../..", import.meta.url)), args.find((arg) => !arg.startsWith("--")));
  console.log(args.includes("--ios") ? `ios_screens=${iosScreens(plan).join(" ")}` : JSON.stringify(plan, null, 2));
}
