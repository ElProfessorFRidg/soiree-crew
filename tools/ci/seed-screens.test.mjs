import { expect, it } from "vitest";
import { DEFAULT_STATE, NEXT_MORNING, PARAMS, SEEDED, SITUATIONS } from "./screen-scenes.mjs";
import { seedEvening, seedMorning } from "./seed-screens.mjs";
import { fillParams, phoneOf, startServer, summaryOf, untranslated } from "./take-screens.mjs";

it("plays every situation of the pictures on the real server", async () => {
  const server = await startServer();
  try {
    const { states: evening, story } = await seedEvening(server);
    const ask = async ({ me }, path) => (await fetch(server.url + path, { headers: { authorization: `Bearer ${me.token}` } })).json();
    const tonight = async (name) => (await ask(evening[name], "/v1/parties")).parties.find((party) => party.id === evening[name].ids.partyId);
    expect(await Promise.all(["bar-party", "home-party", "host-party", "no-crew-party"].map(tonight))).toMatchObject([
      { place: { kind: "venue", name: "Le Zinc" } }, { place: { kind: "home", hostId: evening["home-party"].me.id } }, { place: { kind: "home", name: "Inès" } }, { place: { kind: "outside" } },
    ]);
    expect((await ask(evening["no-crew-party"], "/v1/crews")).crews).toEqual([]);
    const states = { ...evening, ...(await seedMorning({ states: evening, story })) };
    // `missing` is what the server refused: the pictures would be skipped, and nobody would look for them.
    expect(Object.entries(states).flatMap(([name, state]) => (state.missing ? [`${name}: ${state.missing}`] : []))).toEqual([]);
    for (const { state, routes } of SITUATIONS) for (const route of routes) expect(fillParams(PARAMS[route] ?? {}, states[state].ids), `${route} in ${state}`).not.toBeNull();
    for (const id of SEEDED) expect(states[DEFAULT_STATE].ids[id], id).toMatch(/^[0-9a-f-]{36}$/);
    expect((await ask(states["keep-group"], "/v1/invitations")).crewOffers).toMatchObject([{ name: "Les Quais", from: "Léa" }]);
    expect(NEXT_MORNING.every((name) => states[name].me)).toBe(true);
  } finally {
    server.close();
  }
}, 60_000);

it("gives the phone what the app stored, and nothing on the first launch", () => {
  const me = { id: "u", token: "t", username: "lea1", name: "Léa", profile: { weightKg: 62 }, drinks: [{ id: "d" }], water: [] };
  const phone = phoneOf({ me, ids: { partyId: "p" }, celebrated: {} }, { state: "bar-party", params: {} }, "http://server");
  expect(JSON.parse(phone.local["crew-app-v1"]).state).toMatchObject({ accountUserId: "u", drinks: [{ id: "d", sync: "saved" }] });
  expect(phone.session["crew.session.token"]).toBe("t");
  expect(phoneOf({ me: null, ids: {} }, { state: "first-run", params: {} }, "http://server")).toEqual({ local: {}, session: {} });
  expect(fillParams({ id: "$partyId", tab: "map" }, { partyId: "p" })).toEqual({ id: "p", tab: "map" });
  expect(fillParams({ id: "$poolId" }, {})).toBeNull();
});

it("sees a missing translation, not a time, a price or an address", () => {
  expect(untranslated("Nouvelle soirée\npartyCode.title\n0.2.0\n21.30\nLes Quais.\nwww.example.com/i/AB12\npartyCode.title\nnewParty.kind.trip")).toEqual(["partyCode.title", "newParty.kind.trip"]);
});

it("lists each picture with its reason, its problems and what was left out", () => {
  const scene = { kind: "changed", route: "/bars", state: "bar-party", reason: "bars.tsx changed" };
  const summary = summaryOf({ seconds: 40, pictures: [{ file: "01-bars.png", scene, problems: ["crash: a | b"] }], skipped: [{ route: "/crew", state: "keep-group", reason: "not yet" }] });
  expect(summary).toContain("### 1 pictures in 40 s, 1 with a problem");
  expect(summary).toContain("| 01-bars.png | `/bars` | In a live party at a bar | bars.tsx changed | crash: a \\| b |");
  expect(summary).toContain("- `/crew` (The morning after, asked to keep the group): not yet");
});
