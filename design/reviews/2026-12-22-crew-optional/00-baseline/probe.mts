// Usage: tsx probe.ts <repo root>. Runs the real server in memory and prints what a user would get.
import { randomBytes, randomUUID } from "node:crypto";
const root = process.argv[2]!;
const { buildApp } = await import(`${root}/apps/server/src/app.ts`);
const { Sealer } = await import(`${root}/apps/server/src/crypto.ts`);
const { connectPglite, migrate } = await import(`${root}/apps/server/src/db.ts`);
const { LiveHub } = await import(`${root}/apps/server/src/live.ts`);
const H = 3_600_000, MIN = 60_000;
let clock = Date.UTC(2026, 9, 24, 18, 0); // Saturday 20:00 Paris
async function fresh() {
  clock = Date.UTC(2026, 9, 24, 18, 0);
  const db = await connectPglite(); await migrate(db);
  const app = await buildApp({ db, sealer: new Sealer(randomBytes(32).toString("base64")), live: new LiveHub(), now: () => clock, publicUrl: "https://crew.test", hashSecret: "x" });
  const call = async (u: any, method: string, url: string, payload?: unknown) => { const r = await app.inject({ method, url, headers: u?.auth, ...(payload ? { payload } : {}) } as any); return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null }; };
  const account = async (n: string) => { const r = await call(null, "POST", "/v1/accounts", { birthDate: "1990-01-01", username: n, displayName: n }); const u = { id: r.body.user.id, auth: { authorization: `Bearer ${r.body.token}` } };
    await call(u, "POST", "/v1/mutations", { mutations: [{ key: randomUUID(), mutation: { kind: "profile.set", profile: { weightKg: 70, bodyModel: "male", declaredBody: "male", healthConsentAt: 1 } } }] }); return u; };
  const drink = async (u: any, at = clock) => { const id = randomUUID(); await call(u, "POST", "/v1/mutations", { mutations: [{ key: randomUUID(), mutation: { kind: "drink.add", drink: { id, presetId: "m-pint", kind: "pint", volumeMl: 500, abv: 0.05, consumedAt: at, loggedAt: at, withFood: false } } }] }); return id; };
  const crew = async (u: any, name: string, ...others: any[]) => { const id = (await call(u, "POST", "/v1/crews", { name })).body.crew.id; if (others.length) { const { code } = (await call(u, "POST", `/v1/crews/${id}/invites`)).body; for (const o of others) await call(o, "POST", `/v1/invites/${code}/accept`); } return id; };
  const party = async (u: any, crewId: string | undefined, startsAt = clock, endsAt = clock + 8 * H) => { const id = randomUUID(); const r = await call(u, "POST", "/v1/parties", { id, ...(crewId ? { crewId } : {}), name: "Samedi", mood: "party", kind: "party", startsAt, endsAt }); return { id, ...r }; };
  return { db, app, call, account, drink, crew, party };
}
const out: string[] = []; const say = (id: string, text: string) => { out.push(`${id}  ${text}`); };
type W = Awaited<ReturnType<typeof fresh>>;
const cases: ((w: W) => Promise<void>)[] = [
  async (w) => { const a = await w.account("lea1"); const p = await w.party(a, undefined); say("P1", `party without a crew -> ${p.status} ${JSON.stringify(p.body)}`); },
  async (w) => { const a = await w.account("lea1"), b = await w.account("tom1"); const c = await w.crew(a, "Quais", b);
    for (let i = 0; i < 4; i++) { await w.drink(a); clock += 40 * MIN; }
    const lb = (await w.call(b, "GET", `/v1/crews/${c}/leaderboard?period=month&metric=drinks`)).body.rows.find((r: any) => r.userId === a.id);
    const mine = (await w.call(a, "GET", `/v1/crews/${c}/leaderboard?period=month&metric=drinks`)).body.rows.find((r: any) => r.userId === a.id);
    const nights = (await w.call(a, "GET", `/v1/crews/${c}/leaderboard?period=month&metric=nights`)).body.rows.find((r: any) => r.userId === a.id);
    const stats = (await w.call(a, "GET", `/v1/crews/${c}/stats`)).body; const feed = (await w.call(b, "GET", `/v1/crews/${c}/feed`)).body;
    say("P2", `in a crew, 4 drinks logged, no party created -> board value=${mine.value}, reasons=${JSON.stringify(mine.byReason)}; crew mate sees value=${lb.value}; nights=${nights.value}; crew stats nights=${stats.totalNights}; feed lines=${JSON.stringify((feed.items ?? []).map((i: any) => i.kind))}`); },
  async (w) => { const a = await w.account("lea1"), b = await w.account("tom1"); const c = await w.crew(a, "Quais", b); const p = await w.party(a, c);
    for (let i = 0; i < 3; i++) { clock += 30 * MIN; await w.drink(b); }
    const m = async () => (await w.call(a, "GET", `/v1/parties/${p.id}/live`)).body.members.find((x: any) => x.userId === b.id); const before = await m();
    await w.call(b, "POST", `/v1/parties/${p.id}/response`, { response: "going" }); const after = await m();
    say("P3", `Tom forgot to answer the invitation, logs 3 drinks -> live shows drinks=${before.drinks} bac=${before.bac}; answers "going" at last -> drinks=${after.drinks} bac=${after.bac}`);
    await w.call(a, "POST", `/v1/parties/${p.id}/close`); const recap = (await w.call(a, "GET", `/v1/parties/${p.id}/recap`)); say("P3b", `recap (${recap.status}) people: ${JSON.stringify((recap.body.people ?? recap.body.members ?? recap.body.participants ?? []))} keys=${Object.keys(recap.body)}`); },
  async (w) => { const a = await w.account("lea1"), b = await w.account("tom1"); const c = await w.crew(a, "Quais", b); await w.drink(a); clock += 30 * MIN; await w.drink(a); clock += 10 * MIN;
    const p = await w.party(a, c, clock - H); const me = (await w.call(a, "GET", `/v1/parties/${p.id}/live`)).body.members.find((x: any) => x.userId === a.id);
    say("P4", `2 drinks, then the party is created with a start before them -> live drinks=${me.drinks} bac=${me.bac}`); },
  async (w) => { const a = await w.account("lea1"); const r = await w.call(a, "POST", "/v1/sos", {}); say("P5", `SOS, account without a crew -> ${r.status} ${JSON.stringify(r.body)}`);
    await w.crew(a, "Solo"); const s = await w.call(a, "POST", "/v1/sos", {}); say("P5b", `SOS, alone in the crew just created -> ${s.status}, alerts=${s.body.ids.length}, people told=0`); },
  async (w) => { const a = await w.account("lea1"), g = await w.account("max1"); const c = await w.crew(a, "Quais"); const p = await w.party(a, c); await w.call(a, "POST", `/v1/parties/${p.id}/guests`, { userId: g.id }); await w.call(g, "POST", `/v1/parties/${p.id}/response`, { response: "going" });
    const r = await w.call(g, "POST", "/v1/sos", { partyId: p.id }); say("P6", `SOS from a guest of the party (not in its crew) -> ${r.status} ${JSON.stringify(r.body)}`); },
  async (w) => { const a = await w.account("lea1"), b = await w.account("tom1"), d = await w.account("ines1"); const c1 = await w.crew(a, "Quais", b), c2 = await w.crew(a, "Fac", d); const p1 = await w.party(a, c1), p2 = await w.party(a, c2); clock += 5 * MIN; await w.drink(a); await w.drink(a);
    const n = async (p: string) => (await w.call(a, "GET", `/v1/parties/${p}/live`)).body.members.find((x: any) => x.userId === a.id).drinks; say("P7", `two crews out together, two parties, 2 drinks -> party 1 shows ${await n(p1.id)}, party 2 shows ${await n(p2.id)}`); },
  async (w) => { const a = await w.account("lea1"), f = await w.account("max1"); await w.call(a, "POST", `/v1/users/${f.id}/friend`); const r1 = await w.call(f, "POST", `/v1/users/${a.id}/friend`); await w.call(a, "PUT", "/v1/status", { night: "2026-10-24", status: "going_out" });
    const prof = await w.call(f, "GET", `/v1/users/${a.id}/profile`); const radars = (await w.call(f, "GET", "/v1/crews")).body.crews?.length; await w.drink(a); const fr = (await w.call(f, "GET", "/v1/friends")).body; say("P8", `friends (${JSON.stringify(r1.body)}), Lea sets "going out" and drinks -> friend's profile view keys: ${JSON.stringify(prof.body).slice(0, 600)}; friends list entry: ${JSON.stringify(fr.friends)}; crews (where a radar would live): ${radars}`); },
  async (w) => { const a = await w.account("lea1"); const c = await w.crew(a, "Quais"); const p = await w.party(a, c); clock += H; const at = clock; clock += H; await w.call(a, "POST", `/v1/parties/${p.id}/close`); await w.drink(a, at); const me = (await w.call(a, "GET", `/v1/parties/${p.id}/live`)).body; const n = (await w.db.query("select party_id from drinks where user_id = $1", [a.id]))[0]; say("P9", `drink taken during the party, phone offline, sent after the party was closed -> party_id=${n.party_id}`); },
];
for (const run of cases) { const w = await fresh(); try { await run(w); } catch (e) { say("ERR", String((e as Error).stack).slice(0, 300)); } await w.app.close(); await w.db.close(); }
console.log(out.join("\n")); process.exit(0);
