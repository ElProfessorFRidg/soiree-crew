// The people in the CI pictures: every situation of screen-scenes.mjs, played through the server's own routes, in
// order, on a clock moved along with the story. Everyone and every place here is made up.
import { createHash } from "node:crypto";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
/** Always the same Saturday, so two runs can be compared: 22:15 in Paris, then 10:30 the next morning. */
export const EVENING = Date.UTC(2026, 11, 19, 21, 15);
export const MORNING = Date.UTC(2026, 11, 20, 9, 30);
/** Eight in the evening, that Saturday. */
const START = EVENING - 135 * MIN;
const NIGHT = "2026-12-19";

const VENUES = [
  { name: "Le Zinc", kind: "bar", lat: 48.8638, lng: 2.3797 },
  { name: "La Capsule", kind: "bar", lat: 48.8667, lng: 2.3806 },
  { name: "Quai 12", kind: "club", lat: 48.8469, lng: 2.3653 },
  { name: "Chez Odette", kind: "bar", lat: 48.8584, lng: 2.3863 },
];
/** Where the phone is: beside the first one, so that its pin shows, with an accuracy that lets the app recognise it. */
export const HERE = { latitude: VENUES[0].lat - 0.0009, longitude: VENUES[0].lng + 0.0006, accuracy: 60 };

const DRINKS = {
  pint: { presetId: "m-pint", kind: "pint", volumeMl: 500, abv: 0.05 },
  wine: { presetId: "m-wine", kind: "wine", volumeMl: 120, abv: 0.12 },
  cocktail: { presetId: "m-cocktail", kind: "cocktail", volumeMl: 200, abv: 0.1 },
};
const BODIES = { Léa: ["female", 62], Tom: ["male", 78], Inès: ["female", 58], Sam: ["male", 72], Jade: ["female", 64], Hugo: ["male", 75] };

/** The same ids in the same order every time, or two runs would not look alike. */
export function idsFrom(name) {
  let count = 0;
  return () => createHash("sha256").update(`${name} ${++count}`).digest("hex").replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, "$1-$2-4$3-8$4-$5");
}

/** One story: `call` talks to the server, `at` moves its clock. */
function story({ url, setClock }) {
  let time = 0;
  let people = 0;
  const newId = idsFrom("story");
  const call = async (person, method, path, body) => {
    const response = await fetch(url + path, {
      method,
      headers: { ...(body ? { "content-type": "application/json" } : {}), ...(person ? { authorization: `Bearer ${person.token}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : null;
  };
  const mutate = (person, ...mutations) => call(person, "POST", "/v1/mutations", { mutations: mutations.map((mutation) => ({ key: newId(), mutation })) });
  const at = async (when) => {
    time = when;
    await setClock(when);
  };
  return {
    call,
    at,
    newId,
    /** Things that happen at a given minute of a night, whatever the order they are written in. */
    async play(from, events) {
      for (const [minutes, what] of [...events].sort((a, b) => a[0] - b[0])) {
        await at(from + minutes * MIN);
        await what();
      }
    },
    async person(name) {
      const [body, weightKg] = BODIES[name];
      const username = `${name.normalize("NFD").replace(/[^a-z]/gi, "").toLowerCase()}${++people}`;
      const { user, token } = await call(null, "POST", "/v1/accounts", { username, displayName: name, birthDate: "2000-05-04" });
      const profile = { weightKg, bodyModel: body, declaredBody: body, healthConsentAt: time };
      const person = { id: user.id, token, username, name, profile, drinks: [], water: [] };
      await mutate(person, { kind: "profile.set", profile });
      return person;
    },
    /** The first one creates the crew, the others come with its invite code. */
    async crew(name, [owner, ...others]) {
      const { crew } = await call(owner, "POST", "/v1/crews", { name });
      const { code } = await call(owner, "POST", `/v1/crews/${crew.id}/invites`);
      for (const other of others) await call(other, "POST", `/v1/invites/${code}/accept`);
      return crew.id;
    },
    async venues(person, crewId) {
      const ids = VENUES.map(() => newId());
      for (const [i, venue] of VENUES.entries()) await call(person, "POST", `/v1/crews/${crewId}/venues`, { id: ids[i], ...venue });
      return ids;
    },
    async party(host, crewId, name, { startsAt = time, going = [], place } = {}) {
      const id = newId();
      await call(host, "POST", "/v1/parties", { id, crewId, name, mood: "party", kind: "party", startsAt, endsAt: startsAt + 8 * HOUR, ...(place ? { place } : {}) });
      for (const person of going) await call(person, "POST", `/v1/parties/${id}/response`, { response: "going" });
      return { id };
    },
    /** Logged as it is drunk, and confirmed by a friend at the same table: only those count in the rankings. */
    async drink(person, kind, friend) {
      const drink = { id: newId(), ...DRINKS[kind], consumedAt: time, loggedAt: time, withFood: false };
      await mutate(person, { kind: "drink.add", drink });
      person.drinks.push(drink);
      if (friend) await call(friend, "POST", `/v1/drinks/${drink.id}/confirm`);
    },
    async water(person) {
      const water = { id: newId(), at: time };
      await mutate(person, { kind: "water.add", water });
      person.water.push(water);
    },
    /** The first player has the fewest penalties, so wins. */
    async game(person, { crewId, partyId, gameId, players }) {
      await call(person, "POST", "/v1/games/results", { id: newId(), crewId, partyId, gameId, playedAt: time, members: players.map((player, i) => ({ userId: player.id, penalties: 2 + i })), guests: [] });
    },
    /** Everyone stands a few metres apart: two phones never send the very same position. */
    async checkIn(people, venueIds, index) {
      for (const [i, person] of people.entries()) {
        const { lat, lng } = VENUES[index];
        const shift = (i + 1) * 0.00003 + (time % 97) * 0.0000001;
        await call(person, "POST", "/v1/checkins", { id: newId(), venueId: venueIds[index], lat: lat + shift, lng: lng + shift, accuracy: 12, mocked: false, deviceNow: time, private: false });
      }
    },
  };
}

const friends = async ({ call }, a, b) => {
  await call(a, "POST", `/v1/users/${b.id}/friend`);
  await call(b, "POST", `/v1/users/${a.id}/friend`);
};

/** A crew with a past (three nights, a pool, a poll, games), tonight together in a bar. */
async function regulars(s) {
  await s.at(START - 28 * DAY);
  const [lea, tom, ines, sam, jade] = [await s.person("Léa"), await s.person("Tom"), await s.person("Inès"), await s.person("Sam"), await s.person("Jade")];
  const all = [lea, tom, ines, sam, jade];
  const crewId = await s.crew("Les Quais", [tom, lea, ines, sam, jade]);
  const venueIds = await s.venues(tom, crewId);
  await friends(s, lea, tom);
  await friends(s, lea, ines);

  const nights = [
    { ago: 21, venue: 1, name: "Anniv de Sam", there: [lea, tom, ines, sam], glasses: [3, 4, 2, 5], game: "verdict" },
    { ago: 15, venue: 2, name: "Vendredi au Quai 12", there: [lea, tom, jade], glasses: [2, 3, 4], game: "quickDraw" },
    { ago: 7, venue: 0, name: "Fin des partiels", there: all, glasses: [3, 4, 3, 3, 2], game: "neverEver" },
  ];
  const poolId = s.newId();
  for (const { ago, venue, name, there, glasses, game } of nights) {
    const from = START - ago * DAY;
    await s.at(from);
    const { id } = await s.party(tom, crewId, name, { going: there.filter((person) => person !== tom) });
    const drinks = there.flatMap((person, i) => Array.from({ length: glasses[i] }, (_, glass) => [45 + glass * 55 + i * 7, () => s.drink(person, ["pint", "wine", "cocktail"][(i + glass) % 3], there[(i + 1) % there.length])]));
    await s.play(from, [
      [30, () => s.checkIn(there, venueIds, venue)],
      ...drinks,
      ...there.map((person, i) => [150 + i * 5, () => s.water(person)]),
      [180, () => s.game(tom, { crewId, partyId: id, gameId: game, players: there.map((_, i) => there[(i + ago) % there.length]) })],
      [360, () => s.call(tom, "POST", `/v1/parties/${id}/close`)],
    ]);
    if (ago !== 7) continue;
    const memberIds = all.map((person) => person.id);
    await s.call(tom, "POST", `/v1/crews/${crewId}/pools`, { id: poolId, name, currency: "EUR", partyId: id, memberIds });
    for (const [payer, description, amount] of [[tom, "Tournée au Zinc", 4200], [lea, "Pizzas", 5850], [ines, "Taxi du retour", 2340]]) {
      await s.call(payer, "POST", `/v1/pools/${poolId}/expenses`, { id: s.newId(), description, payerId: payer.id, amount, currency: "EUR", split: { kind: "equal", members: memberIds } });
    }
  }

  await s.at(START - 2 * DAY);
  const slots = [12, 13].map((days) => ({ id: s.newId(), startsAt: START + days * DAY, endsAt: START + days * DAY + 6 * HOUR }));
  const pollId = s.newId();
  await s.call(ines, "POST", `/v1/crews/${crewId}/polls`, { id: pollId, title: "Nouvel an", place: "Quai 12", slots });
  for (const [person, answers] of [[ines, ["yes", "maybe"]], [tom, ["yes", "no"]], [sam, ["maybe", "yes"]]]) {
    await s.call(person, "PUT", `/v1/polls/${pollId}/votes`, { votes: Object.fromEntries(slots.map((slot, i) => [slot.id, answers[i]])) });
  }
  await s.call(jade, "PUT", `/v1/crews/${crewId}/want-to-go`, { venueId: venueIds[3], want: true });

  await s.at(START);
  const { id: partyId } = await s.party(tom, crewId, "Samedi au Zinc", { going: [lea, ines, sam], place: { kind: "venue", venueId: venueIds[0] } });
  for (const [person, status] of [[tom, "going_out"], [ines, "going_out"], [jade, "home"]]) await s.call(person, "PUT", "/v1/status", { night: NIGHT, status });
  return {
    people: { lea, tom, ines, sam },
    me: lea,
    ids: { crewId, partyId, venueId: venueIds[0], poolId, userId: tom.id },
    tonight: [
      [30, () => s.checkIn([tom, lea, ines, sam], venueIds, 0)],
      [40, () => s.drink(tom, "pint", lea)], [45, () => s.drink(lea, "pint", tom)], [50, () => s.drink(sam, "pint", ines)], [60, () => s.drink(ines, "wine", sam)],
      [70, () => s.water(lea)], [75, () => s.drink(tom, "pint", sam)], [90, () => s.drink(lea, "wine", ines)], [105, () => s.drink(sam, "cocktail", tom)],
      // Nobody has confirmed this one yet.
      [120, () => s.drink(tom, "pint")],
      ...later(s, [lea, ines, sam]),
    ],
  };
}

/** Friends who know each other, tonight at eight, with nothing planned yet. */
async function crewTonight(s, names) {
  const people = [];
  for (const name of names) people.push(await s.person(name));
  return { people, crewId: await s.crew("Les Quais", people) };
}

/** Something logged in the last minutes, or the app warns that a friend has gone quiet, over every screen. */
const later = (s, people) => people.map((person, i) => [122 + i, () => s.water(person)]);

/** One glass for me: from two on the app switches to its simpler screens, already pictured in the bar. */
const glasses = (s, me, others) => [
  ...(me ? [[80, () => s.drink(me, "wine")]] : []),
  ...others.flatMap((person, i) => [[65 + i * 5, () => s.drink(person, i % 2 ? "wine" : "pint")], ...(i % 2 ? [] : [[115 + i, () => s.drink(person, "pint")]])]),
  ...later(s, me ? [me, ...others] : others),
];

async function invited(s) {
  const { people: [tom, lea, ines, sam], crewId } = await crewTonight(s, ["Tom", "Léa", "Inès", "Sam"]);
  const venueIds = await s.venues(tom, crewId);
  const { id: partyId } = await s.party(tom, crewId, "Samedi au Zinc", { startsAt: START + 60 * MIN, going: [ines, sam], place: { kind: "venue", venueId: venueIds[0] } });
  const there = [tom, ines, sam];
  return { me: lea, ids: { crewId, partyId, venueId: venueIds[0], userId: tom.id }, tonight: [[63, () => s.checkIn(there, venueIds, 0)], ...glasses(s, null, there)] };
}

/** The same evening at Léa's, or at a friend's. */
async function atHome(s, host) {
  const { people, crewId } = await crewTonight(s, [host, ...["Léa", "Tom", "Inès", "Sam"].filter((name) => name !== host)]);
  const [owner, ...guests] = people;
  const party = await s.party(owner, crewId, "Apéro", { going: guests, place: { kind: "home", hostId: owner.id } });
  for (const label of ["Glaçons", "Chips", "Enceinte"]) await s.call(owner, "POST", `/v1/parties/${party.id}/items`, { id: s.newId(), label });
  const me = people.find((person) => person.name === "Léa");
  const others = people.filter((person) => person !== me);
  return { me, ids: { crewId, partyId: party.id, userId: others[0].id }, tonight: glasses(s, me, others) };
}

async function twoCrews(s) {
  const { people: [lea, tom, ines], crewId } = await crewTonight(s, ["Léa", "Tom", "Inès"]);
  const [hugo, jade] = [await s.person("Hugo"), await s.person("Jade")];
  const otherCrew = await s.crew("BDE Info", [hugo, lea, jade]);
  const { id: partyId } = await s.party(hugo, otherCrew, "Intégration", { going: [lea, jade] });
  await s.call(tom, "PUT", "/v1/status", { night: NIGHT, status: "going_out" });
  return { me: lea, ids: { crewId, partyId, userId: tom.id }, tonight: glasses(s, lea, [hugo, tom, jade, ines]) };
}

/** Nobody here has a crew: the friends came with the code of the party. */
async function withoutCrew(s) {
  const [lea, tom, ines, sam] = [await s.person("Léa"), await s.person("Tom"), await s.person("Inès"), await s.person("Sam")];
  const { id: partyId } = await s.party(lea, undefined, "Apéro sur les quais", { place: { kind: "outside" } });
  const { code } = await s.call(lea, "POST", `/v1/parties/${partyId}/invites`);
  for (const guest of [tom, ines, sam]) await s.call(guest, "POST", `/v1/invites/${code}/accept`);
  return { guests: [tom, ines, sam], me: lea, ids: { partyId, userId: tom.id }, tonight: glasses(s, lea, [tom, ines, sam]) };
}

/** The next morning its host wants a crew out of it. The phone is a guest's, who has not answered yet. */
async function keepGroup(s, { guests, me, ids }) {
  if (!me) throw new Error("there was no such party");
  // Everyone is home, or the app asks about that first.
  for (const person of [me, ...guests]) await s.call(person, "POST", `/v1/parties/${ids.partyId}/status`, { homeSafe: true });
  await s.call(me, "POST", `/v1/parties/${ids.partyId}/keep`, { name: "Les Quais" });
  return { me: guests[0], ids };
}

/** What a situation gives, or why the server refused it: its pictures are skipped, the others must not suffer. */
const attempt = (seed) => seed().catch((error) => ({ missing: error.message }));

/** The crew milestones this phone has celebrated already: the card would cover the crew screen. */
async function celebrate({ call }, states) {
  for (const state of Object.values(states)) {
    if (!state.me) continue;
    const { crews } = await call(state.me, "GET", "/v1/crews");
    state.celebrated = {};
    for (const { id } of crews) state.celebrated[id] = ((await call(state.me, "GET", `/v1/crews/${id}/stats`)).moments ?? []).map((moment) => moment.id);
  }
  return states;
}

/** Every situation of the evening: who I am in it, and the ids its screens need. One the server refuses has `missing` instead. */
export async function seedEvening(server) {
  const s = story(server);
  const states = { "first-run": { me: null, ids: {} }, "bar-party": await regulars(s) };
  const others = { alone: async () => ({ me: await s.person("Léa"), ids: {} }), invited: () => invited(s), "two-crews": () => twoCrews(s), "no-crew-party": () => withoutCrew(s), "home-party": () => atHome(s, "Léa"), "host-party": () => atHome(s, "Inès") };
  for (const [name, seed] of Object.entries(others)) states[name] = await attempt(seed);
  await s.play(START, Object.values(states).flatMap((state) => state.tonight ?? []));
  await s.at(EVENING);
  await celebrate(s, states);
  states["bar-party"].ids.drinkId = states["bar-party"].me.drinks.at(-1).id;
  return { states, story: s };
}

/** The end of the same night in the bar, then the next morning. */
export async function seedMorning({ story: s, states: { "bar-party": bar, "no-crew-party": noCrew } }) {
  const { people: { lea, tom, ines, sam }, ids } = bar;
  const { crewId, partyId } = ids;
  await s.play(EVENING, [
    [50, () => s.drink(lea, "pint", tom)], [55, () => s.drink(tom, "pint", lea)], [60, () => s.drink(sam, "pint", ines)], [70, () => s.drink(ines, "wine", sam)],
    [90, () => s.game(sam, { crewId, partyId, gameId: "neverEver", players: [lea, tom, ines, sam] })],
    [110, () => s.drink(tom, "cocktail", sam)], [115, () => s.drink(lea, "cocktail", ines)], [150, () => s.water(lea)],
    [160, () => s.call(ines, "POST", `/v1/parties/${partyId}/quotes`, { id: s.newId(), text: "Je rentre dans cinq minutes, promis.", saidBy: tom.id })],
    [180, () => s.call(tom, "POST", `/v1/parties/${partyId}/close`)],
    ...[lea, tom, ines].map((person, i) => [220 + i * 9, () => s.call(person, "POST", `/v1/parties/${partyId}/status`, { homeSafe: true })]),
  ]);
  await s.at(MORNING);
  return celebrate(s, {
    "morning-after": { me: lea, ids: { ...ids, drinkId: lea.drinks.at(-1).id } },
    "keep-group": await attempt(() => keepGroup(s, noCrew)),
  });
}
