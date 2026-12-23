// Takes the planned pictures of the web app, signed in to a real server with made-up people (docs/ALTSTORE.md):
//
//   node tools/ci/take-screens.mjs <plan.json> <exported web app> <output folder>
//
// PLAYWRIGHT_CORE  folder of playwright-core, when it is not installed in the repository
// CHROME_PATH      browser to use (default: the Google Chrome of the GitHub runners)
//
// It writes one PNG per screen, contact-sheet.png and summary.md. A screen with a problem is reported, never fatal.
import { fork } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { addressOf } from "./plan-screens.mjs";
import { NEXT_MORNING, STATES } from "./screen-scenes.mjs";
import { EVENING, HERE, MORNING, seedEvening, seedMorning } from "./seed-screens.mjs";

const VIEW = { width: 390, height: 844 };
/** Pictures taken side by side. */
const AT_ONCE = 4;
/** The entrance animations and the first answers of the server. */
const SETTLE_MS = 1_200;
const TILES = /^https:\/\/(server\.arcgisonline\.com|tile\.openstreetmap\.org)\//;
/**
 * Answers the app expects: every picture is a new phone of the same person, which the chat tells apart with 409,
 * and "am I an operator?" is answered with 403.
 */
const EXPECTED = /^409 \w+ \/v1\/(chat|conversations)\/|^403 GET \/v1\/operator\/claims$/;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".ttf": "font/ttf", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".wasm": "application/wasm", ".mp3": "audio/mpeg", ".wav": "audio/wav" };

/** What the app would have stored on this phone after the evening so far. */
export function phoneOf({ me, ids, celebrated }, scene, url) {
  if (scene.state === "first-run") return { local: {}, session: {} };
  const app = {
    ageConfirmedAt: 1,
    onboardedAt: 1,
    accountUserId: me.id,
    uploadedToServerAt: 1,
    preferences: { language: "fr", legalCountry: "FR", bacUnit: "g_per_l_blood", currency: "EUR" },
    profile: me.profile,
    drinks: me.drinks.map((drink) => ({ ...drink, sync: "saved" })),
    water: me.water.map((water) => ({ ...water, sync: "saved" })),
    themeChoice: "dark",
    // The pictures never ask GitHub for the latest release.
    checkUpdates: false,
    // Already seen last night, or it would cover every picture of the morning after.
    morningShown: ids.partyId ? [ids.partyId] : [],
    privacySummarySeen: true,
  };
  const players = ["Léa", "Tom", "Inès", "Sam"].map((name, i) => ({ id: `player-${i}`, name, noAlcohol: false, guest: true, crewMemberId: null }));
  const gameId = scene.params.gameId;
  const games = { table: players, session: gameId ? { id: "picture", gameId, level: "normal", timerSeconds: 0, players, startedAt: EVENING } : null };
  const { token, id, username, name } = me;
  return {
    local: Object.fromEntries(Object.entries({ "crew-app-v1": app, "games-v1": games, "celebrated-v1": { seen: celebrated } }).map(([key, state]) => [key, JSON.stringify({ state, version: 0 })])),
    session: { "crew.session.token": token, "crew.server.url": JSON.stringify({ url, userId: id, username, displayName: name }) },
  };
}

/** Lines that are a translation key ("partyCode.title") instead of a text: a language file misses it. */
export const untranslated = (text) => [...new Set(text.split("\n").map((line) => line.trim()).filter((line) => /^[a-z][a-zA-Z]*(\.[a-zA-Z0-9]+)+$/.test(line)))];

/** Swaps the seed's ids in; null when it has none for this screen. */
export function fillParams(params, ids) {
  const filled = Object.entries(params).map(([key, value]) => [key, value.startsWith("$") ? ids[value.slice(1)] : value]);
  return filled.some(([, value]) => value === undefined || value === null) ? null : Object.fromEntries(filled);
}

function serveApp(root) {
  const folder = resolve(root);
  const server = createServer((request, response) => {
    const path = resolve(folder, `.${decodeURIComponent(new URL(request.url, "http://app").pathname)}`);
    // Every address without a file is a route of the app.
    const file = path.startsWith(folder + sep) && existsSync(path) && statSync(path).isFile() ? path : join(folder, "index.html");
    response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    response.end(readFileSync(file));
  });
  return new Promise((done) => server.listen(0, "127.0.0.1", () => done({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() })));
}

/** The app's own server, in a process of its own: its clock and its ids are not the ones of this one. */
export async function startServer() {
  const child = fork(fileURLToPath(new URL("screens-server.mjs", import.meta.url)), [String(EVENING)], { execArgv: ["--import", "tsx"], cwd: fileURLToPath(new URL("../..", import.meta.url)) });
  const stopped = once(child, "exit").then(() => Promise.reject(new Error("The server of the pictures stopped")));
  // Also stops at the end, when nobody waits for an answer any more.
  stopped.catch(() => undefined);
  const answer = async () => (await Promise.race([once(child, "message"), stopped]))[0];
  const { url } = await answer();
  const setClock = async (at) => {
    child.send(at);
    await answer();
  };
  return { url, setClock, close: () => child.connected && child.disconnect() };
}

/** Runs before the app: a clock stopped at the time of the scene, the same luck every time, and what the phone has stored. */
function preparePhone({ at, local, session }) {
  const RealDate = Date;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length) super(...args);
      else super(at);
    }
    static now() {
      return at;
    }
  };
  let luck = 1;
  Math.random = () => (luck = (luck * 16_807) % 2_147_483_647) / 2_147_483_647;
  for (const [key, value] of Object.entries(local)) localStorage.setItem(key, value);
  for (const [key, value] of Object.entries(session)) sessionStorage.setItem(key, value);
}

async function takePicture(browser, { scene, state, at, api, app, file }) {
  const problems = new Set();
  const params = fillParams(scene.params, state.ids);
  const address = addressOf(scene.route, params);
  const context = await browser.newContext({
    viewport: VIEW, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "fr-FR", timezoneId: "Europe/Paris",
    colorScheme: "dark", reducedMotion: "reduce", geolocation: HERE, permissions: ["geolocation"],
  });
  try {
    await context.addInitScript(preparePhone, { at, ...phoneOf(state, scene, api) });
    // Only the app, its server and the map's pictures: the same run gives the same result anywhere.
    await context.route((url) => ![app, api].includes(url.origin) && !TILES.test(url.href), (route) => route.abort());
    const page = await context.newPage();
    let missingTiles = 0;
    page.on("pageerror", (error) => problems.add(`crash: ${error.message.split("\n")[0]}`));
    page.on("console", (message) => {
      // A failed request is reported below, with its address. What a browser cannot do says nothing about a phone.
      if (message.type() === "error" && !/^Failed to load resource|is not supported on web/.test(message.text())) problems.add(`console: ${message.text().split("\n")[0]}`);
    });
    page.on("requestfailed", (request) => TILES.test(request.url()) && (missingTiles += 1));
    page.on("response", (response) => {
      const url = new URL(response.url());
      const answer = `${response.status()} ${response.request().method()} ${url.pathname.replace(/[0-9a-f-]{36}/g, "<id>")}`;
      if (url.origin === api && response.status() >= 400 && !EXPECTED.test(answer)) problems.add(`server: ${answer}`);
    });
    await page.goto(app + address);
    await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => problems.add("still loading after 8 s"));
    await page.waitForTimeout(SETTLE_MS);
    await page.screenshot({ path: file });
    const seen = await page.evaluate(() => ({ path: location.pathname, text: document.body.innerText.trim() }));
    if (seen.path !== address.split("?")[0]) problems.add(`opened ${seen.path} instead`);
    if (seen.text.length < 10) problems.add("empty screen");
    const keys = untranslated(seen.text);
    if (keys.length) problems.add(`no translation: ${keys.join(", ")}`);
    if (missingTiles) problems.add(`${missingTiles} map tiles did not load`);
  } catch (error) {
    problems.add(`no picture: ${error.message.split("\n")[0]}`);
  } finally {
    await context.close();
  }
  return [...problems].map((problem) => problem.slice(0, 200));
}

async function inParallel(jobs, work) {
  const queue = [...jobs];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) await work(job);
  }));
}

const html = (text) => text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);
const KINDS = { changed: "Changed", situation: "Situation", base: "Main screen" };

/** All the pictures on one page, the changed screens first, each with where it is and why it is there. */
async function contactSheet(browser, pictures, file) {
  const page = await browser.newPage({ viewport: { width: 1640, height: 900 } });
  const cards = pictures.filter((picture) => existsSync(picture.path)).map(({ scene, path, problems }) => {
    const image = `data:image/png;base64,${readFileSync(path).toString("base64")}`;
    return `<figure class="${scene.kind}"><img src="${image}"><figcaption><b>${html(scene.name)}</b><i>${html(STATES[scene.state])}</i>${html(scene.kind === "changed" ? scene.reason : KINDS[scene.kind])}${problems.map((problem) => `<em>${html(problem)}</em>`).join("")}</figcaption></figure>`;
  });
  await page.setContent(`<style>
    body { margin: 0; padding: 24px; background: #15110e; color: #e9e1d6; font: 14px/1.35 system-ui, sans-serif; display: grid; grid-template-columns: repeat(6, 1fr); gap: 24px 20px; }
    figure { margin: 0; } img { width: 100%; border-radius: 14px; border: 2px solid #3a322c; box-sizing: border-box; }
    .changed img { border-color: #f4b33d; } figcaption { overflow-wrap: anywhere; } b, i, em { display: block; } b { font-size: 16px; } i { color: #b9ab9a; font-style: normal; } em { color: #ff9c8a; font-style: normal; }
  </style>${cards.join("")}`);
  await page.screenshot({ path: file, fullPage: true });
  await page.close();
}

const cell = (text) => text.replaceAll("|", "\\|").replaceAll("`", "'").replace(/\s+/g, " ");

export function summaryOf({ pictures, skipped, seconds }) {
  const wrong = pictures.filter((picture) => picture.problems.length);
  return [
    `### ${pictures.length} pictures in ${seconds} s${wrong.length ? `, ${wrong.length} with a problem` : ""}`,
    "",
    "Web version of the app with made-up people. The pictures and their contact sheet are in the `screens` artifact.",
    "",
    "| Picture | Screen | Situation | Why | Problem |",
    "|---|---|---|---|---|",
    ...pictures.map(({ file, scene, problems }) => `| ${file} | \`${scene.route}\` | ${STATES[scene.state]} | ${cell(scene.reason)} | ${cell(problems.join("; "))} |`),
    ...(skipped.length ? ["", `<details><summary>${skipped.length} not pictured</summary>`, "", ...skipped.map(({ route, state, params, reason }) => `- \`${route}\`${params ? ` ${Object.values(params).join(" ")}` : ""}${state ? ` (${STATES[state]})` : ""}: ${cell(reason)}`), "", "</details>"] : []),
    "",
  ].join("\n");
}

async function loadBrowser() {
  const folder = process.env.PLAYWRIGHT_CORE;
  const { chromium } = await import(folder ? pathToFileURL(join(resolve(folder), "index.mjs")).href : "playwright-core");
  // Chrome does not read the proxy from the environment.
  const proxy = process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: "127.0.0.1" } } : {};
  return chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", ...proxy });
}

async function main([planFile, web, out]) {
  const started = Date.now();
  const plan = JSON.parse(readFileSync(planFile, "utf8"));
  const skipped = [...plan.skipped];
  const pictures = [];
  mkdirSync(out, { recursive: true });
  const [server, app, browser] = await Promise.all([startServer(), serveApp(web), loadBrowser()]);
  try {
    const take = async (states, at, scenes) => {
      const ready = [];
      for (const [index, scene] of scenes) {
        const state = states[scene.state];
        if (!state.me && scene.state !== "first-run") skipped.push({ route: scene.route, state: scene.state, reason: scene.needs ?? `the seed failed: ${state.missing}` });
        else if (!fillParams(scene.params, state.ids)) skipped.push({ route: scene.route, state: scene.state, reason: "this situation has no such id" });
        else ready.push({ index, scene, state });
      }
      await inParallel(ready, async ({ index, scene, state }) => {
        const file = `${String(index + 1).padStart(2, "0")}-${scene.name}-${scene.state}.png`;
        const path = join(out, file);
        const problems = await takePicture(browser, { scene, state, at, api: server.url, app: app.url, file: path });
        pictures.push({ index, scene, file, path, problems });
      });
    };
    const scenes = [...plan.scenes.entries()];
    const morning = ([, scene]) => NEXT_MORNING.includes(scene.state);
    const evening = await seedEvening(server);
    await take(evening.states, EVENING, scenes.filter((entry) => !morning(entry)));
    // The clock only goes forward: the end of the night comes after the last picture of the evening.
    await take(await seedMorning(evening), MORNING, scenes.filter(morning));
    pictures.sort((a, b) => a.index - b.index);
    await contactSheet(browser, pictures, join(out, "contact-sheet.png"));
  } finally {
    await browser.close();
    app.close();
    server.close();
  }
  writeFileSync(join(out, "summary.md"), summaryOf({ pictures, skipped, seconds: Math.round((Date.now() - started) / 1000) }));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) await main(process.argv.slice(2));
