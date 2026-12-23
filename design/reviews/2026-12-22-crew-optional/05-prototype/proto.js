// Clickable mock-up of the target system. Synthetic people, no network, nothing is saved.
{
const ICONS = {
  plus: "M12 5v14M5 12h14",
  glass: "M7 4h10l-1.2 16H8.2L7 4zM7.4 9h9.2",
  drop: "M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z",
  users: "M9 4.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7zM2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.6a3.4 3.4 0 0 1 0 6.8M18 14.8c2 .6 3.2 2.5 3.5 5.2",
  user: "M12 4a4 4 0 1 1 0 8a4 4 0 1 1 0-8zM4 21c1-4 4.2-6 8-6s7 2 8 6",
  pin: "M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 7.5a2 2 0 1 1 0 4a2 2 0 1 1 0-4z",
  dice: "M4 4h16v16H4zM8.5 8.5h.01M15.5 15.5h.01M15.5 8.5h.01M8.5 15.5h.01M12 12h.01",
  chat: "M4 5h16v11H9l-5 4z",
  x: "M6 6l12 12M18 6L6 18",
  check: "M5 12.5l4.5 4.5L19 7",
  bell: "M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0",
  eye: "M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12zM12 9.5a2.5 2.5 0 1 1 0 5a2.5 2.5 0 1 1 0-5z",
  gear: "M10.45 5.69L10.78 3.08A9 9 0 0 1 13.22 3.08L13.55 5.69A6.5 6.5 0 0 1 16.69 7.5L19.11 6.48A9 9 0 0 1 20.33 8.6L18.24 10.19A6.5 6.5 0 0 1 18.24 13.81L20.33 15.4A9 9 0 0 1 19.11 17.52L16.69 16.5A6.5 6.5 0 0 1 13.55 18.31L13.22 20.92A9 9 0 0 1 10.78 20.92L10.45 18.31A6.5 6.5 0 0 1 7.31 16.5L4.89 17.52A9 9 0 0 1 3.67 15.4L5.76 13.81A6.5 6.5 0 0 1 5.76 10.19L3.67 8.6A9 9 0 0 1 4.89 6.48L7.31 7.5A6.5 6.5 0 0 1 10.45 5.69zM12 9a3 3 0 1 1 0 6a3 3 0 1 1 0-6z",
  link: "M10 14a4 4 0 0 0 5.6 0l3-3a4 4 0 0 0-5.6-5.6l-1 1M14 10a4 4 0 0 0-5.6 0l-3 3a4 4 0 0 0 5.6 5.6l1-1",
  back: "M15 6l-6 6 6 6",
  chev: "M9 6l6 6-6 6",
  euro: "M17 6.5A6 6 0 0 0 7 11v2a6 6 0 0 0 10 4.5M4 10h9M4 14h9",
  camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 10.5a3 3 0 1 1 0 6a3 3 0 1 1 0-6z",
  home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
  cal: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  crown: "M3 8l4.5 4L12 5l4.5 7L21 8l-2 10H5z",
  qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2",
  trash: "M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13",
  moon: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z",
};
const ic = (n, s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n].startsWith("<") ? ICONS[n] : `<path d="${ICONS[n]}"/>`}</svg>`;
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const Q = "\u202f?"; // thin no-break space before the question mark
const list = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} et ${names[names.length - 1]}`);
const n = (count, one, many = `${one}s`) => `${count} ${count > 1 ? many : one}`;

// Synthetic people. Colours are the avatar tokens.
const WHO = { tom: ["Tom", "#F4B33D"], ines: ["Inès", "#8CCBEA"], sam: ["Sam", "#D6C8F2"], max: ["Max", "#9BD8A8"], hugo: ["Hugo", "#F2C6A0"], jade: ["Jade", "#FF9C8A"], lea: ["Léa", "#E8E3D2"] };
const name = (id) => WHO[id][0];
const QUAIS = { id: "quais", name: "Les Quais", members: ["tom", "ines", "sam"], wait: [], board: [["tom", 4, 0], ["lea", 3, 2], ["ines", 3, 0], ["sam", 1, 1]], debt: ["Tom t'a avancé", "6,00 €"], week: [["tom", "x-----x"], ["ines", "x------"], ["sam", "------x"], ["lea", "-------"]], past: [["Samedi 12", "Tom, Inès, toi"], ["Jeudi 10, chez Max", "Tom, toi, et Max"], ["Samedi 5", "Tom, Inès, Sam, toi"]] };
const BDE = { id: "bde", name: "BDE Info", members: ["hugo", "jade"], wait: [], board: [["hugo", 5, 1], ["lea", 2, 3], ["jade", 2, 0]], debt: null, past: [["Vendredi 11", "Hugo, Jade, toi"]] };
const clone = (o) => JSON.parse(JSON.stringify(o));
const SAMEDI = { id: "samedi", name: "Samedi", by: "tom", at: "Le Petit Quai" };

const base = () => ({ tab: "night", page: null, sheet: null, toast: null, account: true, share: "drinks", status: null, day: "night", drinks: 2, water: 0, crews: [], friends: [], out: {}, invite: null, party: null, plans: [], here: null, pill: "tonight", metric: 0, filter: "all", undo: null, keep: null, where: { k: "home" }, polls: 0, week: [], log: [["Pinte", "21 h 05"], ["Pinte", "21 h 50"]], pins: [], alert: false, asked: false, past: [["Jeudi 10", "Personne d'autre", "1 verre"]], msgs: {} });
const SITS = {
  solo: ["Personne", () => ({ ...base(), account: false, share: null })],
  mates: ["Des potes", () => ({ ...base(), friends: ["max", "tom", "ines"], out: { max: 2, tom: 2, ines: 1 }, invite: clone(SAMEDI), past: [["Samedi 12", "Tom, Inès", "4 verres"], ["Jeudi 10", "Personne d'autre", "1 verre"]] })],
  crew: ["Un crew", () => ({ ...base(), friends: ["max"], crews: [clone(QUAIS)], out: { max: 2, tom: 2, ines: 1 }, invite: clone(SAMEDI), past: [["Samedi 12", "Tom, Inès", "4 verres"], ["Jeudi 10", "Tom, Max", "3 verres"], ["Mardi 8", "Personne d'autre", "1 verre"]] })],
  two: ["Deux crews", () => ({ ...base(), friends: ["max"], crews: [clone(QUAIS), clone(BDE)], out: { max: 2, tom: 2, ines: 1, hugo: 3 }, invite: clone(SAMEDI), past: [["Samedi 12", "Tom, Inès", "4 verres"], ["Vendredi 11", "Hugo, Jade", "2 verres"], ["Jeudi 10", "Tom, Max", "3 verres"]] })],
  after: ["Le lendemain", () => ({ ...base(), day: "after", friends: ["max", "jade"], keep: ["max", "jade"], drinks: 0, log: [], past: [["Hier", "Max, Jade", "3 verres"], ["Jeudi 10", "Personne d'autre", "1 verre"]] })],
};
let sit = "solo", old = false, S = SITS.solo[1](), shown = "";

// Everyone I know, once, whatever the group they come from.
const people = () => [...new Set([...S.crews.flatMap((c) => c.members), ...S.friends, ...(S.party?.members ?? [])])];
const crewOf = (id) => S.crews.filter((c) => c.members.includes(id)).map((c) => c.name).join(", ");
const HOSTS = ["tom", "ines"]; // the people at the party I am invited to
const inInvite = (id) => S.invite && HOSTS.includes(id);
const outNow = () => people().filter((id) => S.out[id] !== undefined);
const mine = () => n(S.drinks, "verre");
const bac = () => [0, 0.31, 0.63, 0.98, 1.31, 1.62, 1.9][Math.min(6, S.drinks)];
const fr = (v) => v.toFixed(2).replace(".", ",");

const av = (id, c = "") => `<span class="av ${c}" style="background:${WHO[id][1]}">${name(id)[0]}</span>`;
const sq = (c) => `<span class="av sq" style="background:#E8E3D2">${esc(c.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase())}</span>`;
const stack = (ids) => `<span class="stack">${ids.slice(0, 3).map((id) => av(id)).join("")}</span>`;
const B = (a, label, c = "", v = "", more = "") => `<button type="button" class="btn ${c}" data-a="${a}" data-v="${esc(v)}" ${more}>${label}</button>`;
const icon = (a, i, label, v = "", badge = "") => `<button type="button" class="ib" data-a="${a}" data-v="${esc(v)}" aria-label="${label}">${ic(i)}${badge ? `<i>${badge}</i>` : ""}</button>`;
const row = (a, left, title, sub, right = "", v = "", more = "") => { const inner = `${left}<span class="g"><span class="h3" style="display:block">${title}</span>${sub ? `<span class="s" style="display:block">${sub}</span>` : ""}</span>${right}`; return a ? `<button type="button" class="row" data-a="${a}" data-v="${esc(v)}" ${more}>${inner}</button>` : `<div class="row">${inner}</div>`; };
const crewLine = (id) => (S.crews.length ? `<br>${esc(S.crews.find((c) => c.members.includes(id))?.name ?? "Pote")}` : "");
const face = (left, title, sub, a, v = "") => (a ? `<button type="button" class="face" data-a="${a}" data-v="${v}">${left}<span>${title}</span>${sub ? `<span class="s">${sub}</span>` : ""}</button>` : `<div class="face">${left}<span>${title}</span>${sub ? `<span class="s">${sub}</span>` : ""}</div>`);
const press = (on) => `aria-pressed="${on}"`;
const NEW = `<span class="av new">${ic("plus", 20)}</span>`;

function qr(size) { // a drawing, it opens nothing
  const N = 25, on = (x, y) => { for (const [a, b] of [[0, 0], [N - 7, 0], [0, N - 7]]) { const i = x - a, j = y - b; if (i >= -1 && i < 8 && j >= -1 && j < 8) return i >= 0 && i < 7 && j >= 0 && j < 7 && (i === 0 || i === 6 || j === 0 || j === 6 || (i > 1 && i < 5 && j > 1 && j < 5)); } return ((x * 7 + y * 13 + x * y * 3 + ((x ^ y) % 5)) % 7) < 3; };
  let d = ""; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (on(x, y)) d += `M${x} ${y}h1v1h-1z`;
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${N} ${N}" role="img" aria-label="QR code de la soirée"><path d="${d}" fill="#1E2624"/></svg>`;
}

const inviteLine = () => row("", stack(HOSTS), S.invite.name, `Tom et Inès y sont, ${S.invite.at}`, B("join", "J'y suis", S.party ? "sm g2" : "sm"));
const placeName = (p) => p.k === "bar" ? p.t : p.k === "home" ? "Chez toi" : p.k === "friend" ? (p.t ? `Chez ${name(p.t)}` : "Chez quelqu'un") : "Dehors";
const placeRow = () => `<button type="button" class="where" data-a="sheet" data-v="place">${ic(S.party.place.k === "bar" ? "pin" : S.party.place.k === "out" ? "moon" : "home", 18)}<span class="g">${placeName(S.party.place)}</span>${ic("chev", 18)}</button>`;
const inviteCard = () => `<section class="pan" aria-label="Invitation"><div class="r">${stack(["tom", "ines"])}<div class="g"><div class="h2">${S.invite.name}</div><div class="s">Tom et Inès y sont, ${S.invite.at}</div></div></div><div class="r">${B("join", "J'y suis", "sm f")}${B("coming", "J'arrive", "sm g2 f")}${B("decline", "Pas ce soir", "sm g2 f")}</div></section>`;
function partyCard() {
  const p = S.party; p.place ??= p.mine ? { ...S.where } : { k: "bar", t: SAMEDI.at };
  return `<section class="pan" aria-label="Soirée en cours"><div class="r"><div class="g"><div class="h2">${esc(p.name)}</div>${p.coming ? `<div class="s">T'es en route</div>` : ""}</div>${icon("chat", "chat", "Discussion de la soirée")}${icon("sheet", "gear", "Régler la soirée", "party")}</div>
  ${p.coming ? "" : placeRow()}
  <div class="faces">${p.members.map((id) => face(av(id), name(id), n(S.out[id] ?? 0, "verre") + crewLine(id))).join("")}${p.wait.map((id) => face(av(id, "wait"), name(id), "en attente")).join("")}${face(NEW, "Ajouter", "", "who")}</div>
  ${p.coming ? B("arrived", "J'y suis", "sm") : p.members.length ? `<div class="tools">${[["round", "glass", "Tournée"], ["pot", "euro", "Dépenses"], ["photos", "camera", "Photos"], ["homes", "home", "Rentrer"]].map(([v, i, t]) => `<button type="button" class="tile" data-a="sheet" data-v="${v}">${ic(i)}${t}</button>`).join("")}</div>` : ""}</section>`;
}
function night() {
  const after = S.day === "after", card = S.invite && !S.invite.no && !S.party, line = S.invite && !S.invite.no && S.party;
  const out = outNow().filter((id) => !S.party?.members.includes(id) && !S.party?.wait.includes(id) && !(inInvite(id) && (card || line)));
  let who = "";
  if (after && S.keep) who += `<section class="pan"><div class="r">${stack(S.keep)}<div class="g"><div class="h2">Garder ce groupe${Q}</div><div class="s">${list(S.keep.map(name))}</div></div></div><label class="fld">Nom du crew<input class="inp" id="keepname" maxlength="24" placeholder="Samedi soir" autocomplete="off"></label><div class="r">${B("keep", "Garder", "sm f")}${B("nokeep", "Non", "sm g2 f")}</div></section>`;
  if (S.party) who += partyCard() + (line ? `<div>${inviteLine()}</div>` : ""); else if (card) who += inviteCard();
  if (!after) who += out.length ? `<div class="lbl">${S.party || card ? "Aussi de sortie" : "De sortie"}</div><div class="faces">${out.map((id) => face(av(id), name(id), n(S.out[id], "verre") + crewLine(id))).join("")}${S.party ? "" : face(NEW, "Avec toi" + Q, "", "who")}</div>` : S.party ? "" : row("who", NEW, `T'es avec qui${Q}`, "");
  return `<div class="sc"><div class="r stay"><h2 class="h1 g">${after ? "Aujourd'hui" : "Ce soir"}</h2><button type="button" class="sosb ${S.alert ? "on" : ""}" data-a="sheet" data-v="sos">${S.alert ? "SOS en cours" : "SOS"}</button>${icon("sheet", "bell", "Notifications", "bell", S.invite && !S.invite.no ? 1 : "")}</div>
  <div><div class="bac"><span class="num">${fr(bac())}</span><span class="u">g/L<span class="s" style="display:block">soit ${fr(bac() / 2)} mg/L d'air</span></span></div><p class="s keep" style="margin-top:10px">Estimation, pas un éthylotest. Ne prends jamais le volant sur cette base.</p><button type="button" class="how" data-a="sheet" data-v="how">Comment c'est calculé</button></div>
  ${who}<div>${row("sheet", "", "Ce que t'as bu", `${mine()}, ${n(S.water, "verre")} d'eau`, ic("chev"), "log")}</div></div>
  <div class="dock"><button type="button" class="hero" data-a="drink" data-v="Pinte">${ic("plus")}${S.drinks ? "Encore une pinte" : "Une pinte"}</button><button type="button" class="q w" data-a="water">${ic("drop")}Eau</button><button type="button" class="q" data-a="sheet" data-v="other">${ic("glass")}Autre</button>${S.pins.slice(0, 2).map((p) => `<button type="button" class="q pin" data-a="drink" data-v="${p}">${p}</button>`).join("")}<button type="button" class="q pin add" data-a="sheet" data-v="pin" aria-label="Choisir les verres épinglés">${ic("plus")}</button></div>`;
}
const SHARE = { drinks: "tes verres", out: "que t'es de sortie", none: "rien" };
function mates() {
  const all = people(), out = outNow(), group = S.party ? S.party.members : S.invite ? HOSTS : [], solo = out.filter((id) => !group.includes(id) && !inInvite(id)), rest = all.filter((id) => !out.includes(id));
  const line = (id) => row("", av(id), name(id), [crewOf(id) || "Pote", S.out[id] === undefined ? "" : n(S.out[id], "verre")].filter(Boolean).join(" · "));
  const party = S.party ? row("tab", stack(group.length ? group : ["lea"]), esc(S.party.name), group.length ? `Toi, ${list(group.map(name))}` : "Toi", `<span class="tag am">${S.party.coming ? "En route" : "T'y es"}</span>`, "night") : "";
  const other = S.invite ? inviteLine() : "";
  return `<div class="sc"><div class="r"><h2 class="h1 g">Potes</h2>${icon("who", "plus", "Inviter ou prévoir une soirée")}</div>
  ${S.party ? "" : `<div class="lbl">Dis-le à tes potes et tes crews</div><div class="seg" role="group" aria-label="Ce soir">${["Je sors", "Peut-être", "Pas ce soir"].map((t, i) => `<button type="button" data-a="status" data-v="${i}" ${press(S.status === i)}>${t}</button>`).join("")}</div>`}
  ${all.length ? `<div>${row("sheet", ic("eye"), `Tes potes voient ${S.share ? SHARE[S.share] : "rien"}`, "", ic("chev"), "share")}</div>` : ""}
  ${all.length ? `<div class="lbl">De sortie</div><div>${party}${other}${solo.map(line).join("")}${!party && !other && !solo.length ? `<p class="s">Personne pour l'instant.</p>` : ""}</div>` : `<div>${row("who", NEW, `T'es avec qui${Q}`, "Les gens que t'ajoutes à une soirée restent ici.")}</div>`}
  ${S.plans.length ? `<div class="lbl">Prévu</div><div>${S.plans.map((p, i) => row("plan", `<span class="av sq" style="background:#8CCBEA">${ic("cal", 20)}</span>`, p.day, list(p.who.map(name)), ic("chev"), i)).join("")}</div>` : ""}
  <div class="lbl">Crews</div><div>${S.crews.map((c) => { const o = c.members.filter((m) => S.out[m] !== undefined).length; return row("crew", sq(c), esc(c.name), `${n(c.members.length + 1, "personne")}${o ? `, ${o} de sortie` : ""}`, ic("chev"), c.id); }).join("")}${row("sheet", `<span class="av sq new">${ic("plus", 20)}</span>`, "Nouveau crew", "", "", "newcrew")}${row("sheet", `<span class="av sq new">${ic("qr", 20)}</span>`, "Rejoindre un crew", "", "", "joincrew")}</div>
  ${rest.length ? `<div class="lbl">Les autres</div><div>${rest.map(line).join("")}</div>` : ""}</div>`;
}
function crewPage() {
  const c = S.crews.find((x) => x.id === S.page), pills = [["tonight", "Ce soir"], ["board", "Classement"], ["pot", "Cagnotte"], ["past", "Soirées"]];
  const out = c.members.filter((m) => S.out[m] !== undefined);
  const body = {
    tonight: () => `<div>${[...out, ...c.members.filter((m) => !out.includes(m))].map((m) => row("", av(m, c.wait.includes(m) ? "wait" : ""), name(m), c.wait.includes(m) ? "Pas encore confirmé" : S.out[m] === undefined ? "Pas de sortie" : [n(S.out[m], "verre"), S.party?.members.includes(m) ? "avec toi" : inInvite(m) ? S.invite.name : ""].filter(Boolean).join(" · "))).join("")}</div>${B("whocrew", "Inviter tout le crew", "", c.id)}${c.week ? `<div class="lbl">La semaine</div><table class="wk"><thead><tr><th></th>${["S", "D", "L", "M", "M", "J", "V"].map((d) => `<th scope="col">${d}</th>`).join("")}</tr></thead><tbody>${c.week.map(([id, w]) => `<tr><th scope="row">${id === "lea" ? "Toi" : name(id)}</th>${[...w].map((x, k) => `${id === "lea" ? `<td class="me"><button type="button" class="wb ${S.week.includes(String(k)) ? "y" : ""}" data-a="day2" data-v="${k}" aria-label="Jour ${k + 1}" ${press(S.week.includes(String(k)))}></button></td>` : `<td class="${x === "x" ? "y" : ""}" aria-label="${x === "x" ? "sort" : "rien"}"></td>`}`).join("")}</tr>`).join("")}</tbody></table>` : ""}${S.polls ? `<p class="s">Sondage envoyé, ${S.polls} soirs proposés. Personne n'a encore répondu.</p>` : ""}${B("sheet", "Demander quel soir", "g2", "poll")}`,
    board: () => (c.board.length ? `<div class="seg" role="group" aria-label="Classement par">${["Soirées", "Verres", "Jeux"].map((t, i) => `<button type="button" data-a="metric" data-v="${i}" ${press(S.metric === i)}>${t}</button>`).join("")}</div><div>${c.board.map(([id, v, x], i) => [id, v * [1, 3, 1][S.metric], x * [1, 2, 0][S.metric]]).sort((a, b) => b[1] - a[1]).map(([id, v, x], i) => row("", `<span class="h2" style="width:20px">${i + 1}</span>${av(id)}`, id === "lea" ? "Toi" : name(id), x ? `+${x} sans le crew` : "", `<span class="big">${v}</span>`)).join("")}</div><p class="s">Le classement compte quand quelqu'un du crew est là. Le reste s'affiche à côté.</p>` : `<p class="s">Le classement démarre à la prochaine soirée ensemble.</p>`),
    pot: () => (c.debt ? `<div class="pan"><div class="s">${c.debt[0]}</div><div class="r"><span class="num g" style="font-size:46px">${c.debt[1]}</span>${B("settle", "C'est réglé", "sm", c.id)}</div></div>` : `<p class="s">Tout est réglé.</p>`),
    past: () => (c.past.length ? `<div>${c.past.map(([a, b]) => row("night", "", a, b, ic("chev"), a)).join("")}</div>` : `<p class="s">Rien avant ce soir.</p>`),
  }[S.pill];
  return `<div class="sc"><div class="r">${icon("back", "back", "Retour")}<h2 class="h1 g">${esc(c.name)}</h2>${icon("chat", "chat", "Discussion du crew", c.id)}${icon("sheet", "gear", "Régler le crew", "crewset")}</div><div class="chips" role="group" aria-label="Vue">${pills.map(([k, t]) => `<button type="button" class="chip" data-a="pill" data-v="${k}" ${press(S.pill === k)}>${t}</button>`).join("")}</div>${body()}</div>`;
}
const BARS = [["Le Petit Quai", "120 m", 46, 58, ["tom", "ines"]], ["Chez Léon", "350 m", 72, 34, ["hugo"]], ["La Cale", "600 m", 24, 26, ["max"]]];
function bars() {
  const see = (id) => S.out[id] !== undefined && people().includes(id) && (S.filter === "all" || S.crews.find((c) => c.id === S.filter)?.members.includes(id));
  return `<div class="sc"><h2 class="h1">Bars</h2>${S.crews.length > 1 ? `<div class="chips" role="group" aria-label="Qui">${[["all", "Tout le monde"], ...S.crews.map((c) => [c.id, c.name])].map(([k, t]) => `<button type="button" class="chip" data-a="filter" data-v="${k}" ${press(S.filter === k)}>${esc(t)}</button>`).join("")}</div>` : ""}
  <div class="map"><svg viewBox="0 0 100 80" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Carte des bars autour de toi"><rect width="100" height="80" fill="#232D2A"/><path d="M-5 70C20 60 40 76 105 62V90H-5z" fill="#24404D"/><g stroke="#3D4A46" stroke-width="2.4" fill="none"><path d="M0 20L100 12M0 44L100 36M14 0L22 66M40 0L46 68M66 0L70 66M90 0L92 64"/></g><g stroke="#34403C" stroke-width="1.2"><path d="M0 32L100 24M28 0L34 68M54 0L58 67M80 0L82 64M0 56L100 48"/></g>${BARS.map(([t, , x, y, who]) => { const w = who.filter(see); return `<circle cx="${x}" cy="${y}" r="${w.length ? 5.4 : 3.2}" fill="${S.here === t || w.length ? "#F4B33D" : "#F1EEE6"}"/>${w.length ? `<text x="${x}" y="${y + 1.9}" font-size="5.4" font-family="AO" text-anchor="middle" fill="#1E2624">${w.length}</text>` : ""}`; }).join("")}<circle cx="52" cy="50" r="2.4" fill="#8CCBEA" stroke="#1E2624"/></svg></div>
  <div>${BARS.map(([t, d, , , who]) => { const w = who.filter(see); return row("", "", t, [w.length ? `${list(w.map(name))} y ${w.length > 1 ? "sont" : "est"}` : "", d].filter(Boolean).join(" · "), B("here", S.here === t ? `${ic("check", 18)}Check-in` : "Check-in", `sm ${S.here === t ? "" : "g2"}`, t, press(S.here === t))); }).join("")}</div></div>`;
}
const me = () => `<div class="sc"><h2 class="h1">Moi</h2>${people().length ? `<div>${row("sheet", ic("eye"), `Tes potes voient ${S.share ? SHARE[S.share] : "rien"}`, "", ic("chev"), "share")}</div>` : ""}<div class="lbl">Tes soirées</div><div>${S.day === "night" ? row("", "", "Ce soir", S.party?.members.length ? list(S.party.members.map(name)) : "Personne d'autre", `<span class="h3">${mine()}</span>`) : ""}${S.past.map(([a, b, c]) => row("", "", a, b, `<span class="h3">${c}</span>`)).join("")}</div></div>`;

const head = (t, sub = "") => `<div class="r"><h2 class="h2 g" id="sht">${t}</h2>${icon("close", "x", "Fermer")}</div>${sub}`;
const SHEETS = {
  account: () => `${head("Ton prénom")}<label class="fld">Prénom<input class="inp" id="fname" autocomplete="given-name" value="Léa"></label><label class="fld">Date de naissance<input class="inp" id="birth" type="date" value="2000-05-04"></label>${B("account", "Continuer")}`,
  who: () => {
    const s = S.sheet, known = people().filter((id) => !S.party?.members.includes(id) && !S.party?.wait.includes(id)).sort((a, b) => (S.out[b] !== undefined) - (S.out[a] !== undefined)), count = s.sel.length, days = ["Maintenant", "Demain", "Ven. 25", "Sam. 26"];
    const link = B("link", `${ic("link", 20)}Copier le lien`, "sm g2");
    return `${head(s.day ? `${days[s.day]}, avec qui${Q}` : `Avec qui${Q}`)}${S.party ? "" : `<div class="chips" role="group" aria-label="Quand">${days.map((d, i) => `<button type="button" class="chip" data-a="day" data-v="${i}" ${press(s.day === i)}>${d}</button>`).join("")}</div>`}
    ${known.length ? `<div class="r"><span class="qr">${qr(84)}</span><div class="g col"><span class="h3">Fais scanner</span>${link}</div></div>` : `<div class="col" style="align-items:center"><span class="qr">${qr(196)}</span><span class="h3">Fais scanner</span></div>${link}`}
    ${known.length ? `<div>${S.crews.map((c) => { const ids = c.members.filter((m) => known.includes(m)); return ids.length ? row("selcrew", sq(c), esc(c.name), list(ids.map(name)), `<span class="ck">${ids.every((i) => s.sel.includes(i)) ? ic("check", 18) : ""}</span>`, c.id, `role="checkbox" aria-checked="${ids.every((i) => s.sel.includes(i))}"`) : ""; }).join("")}${known.map((id) => row("sel", av(id), name(id), S.out[id] !== undefined ? "De sortie" : "", `<span class="ck">${s.sel.includes(id) ? ic("check", 18) : ""}</span>`, id, `role="checkbox" aria-checked="${s.sel.includes(id)}"`)).join("")}</div>${B("invite", count ? `Inviter ${n(count, "personne")}` : "Inviter", "stick", "", count ? "" : "disabled")}` : ""}`;
  },
  share: () => `${head("Hors soirée, tes potes voient")}<div class="col">${[["drinks", "Mes verres"], ["out", "Que je suis de sortie"], ["none", "Rien"]].map(([k, t]) => `<button type="button" class="pick" data-a="share" data-v="${k}" ${press(S.share === k)}>${t}${S.share === k ? ic("check") : ""}</button>`).join("")}</div><p class="s">Dans une soirée, les gens présents voient tes verres et ton taux, comme aujourd'hui.</p>`,
  sos: () => { const told = [...new Set([...(S.party?.members ?? []), ...people()])]; // nothing moves when the alert goes out: a second tap must not land on another button
    return `${head("SOS")}${told.length ? `<div class="r">${stack(told)}<span class="h3 g">${list(told.map(name))}</span></div>${S.alert ? `<div class="sent" role="status">${ic("check")}Alerte partie à ${n(told.length, "personne")}</div>` : B("sos", `Prévenir ${n(told.length, "personne")}`, "d")}` : `<p class="h3">Personne à prévenir ici. Appelle.</p>`}${B("call", `${ic("phone", 20)}Appeler le 15`, told.length ? "o" : "d", "15")}${B("call", `${ic("phone", 20)}Appeler le 112`, "o", "112")}${told.length ? `<button type="button" class="btn hold" data-hold="sosoff" ${S.alert ? "" : 'style="visibility:hidden" disabled'}>Maintenir pour annuler l'alerte</button>` : ""}`; },
  how: () => `${head("Comment c'est calculé")}<p>Ton poids, ta morphologie, tes verres et l'heure de chacun. Le vrai taux peut être plus haut.</p>`,
  pin: () => `${head("Verres épinglés, 2 au plus")}<div class="tools two">${DRINKS.map((t) => `<button type="button" class="tile" data-a="pin" data-v="${t}" ${press(S.pins.includes(t))} ${S.pins.length > 1 && !S.pins.includes(t) ? "disabled" : ""}>${S.pins.includes(t) ? ic("check") : ""}${t}</button>`).join("")}</div>`,
  plan: () => { const p = S.plans[S.sheet.i]; return `${head(p.day)}<div>${p.who.map((id) => row("", av(id), name(id), "Pas encore répondu")).join("")}</div>${B("unplan", "Annuler la soirée", "o")}`; },
  poll: () => `${head(`Quel soir${Q}`)}<div class="chips" role="group" aria-label="Soirs">${["Demain", "Mer. 23", "Jeu. 24", "Ven. 25", "Sam. 26"].map((d) => `<button type="button" class="chip" data-a="sel" data-v="${d}" ${press(S.sheet.sel.includes(d))}>${d}</button>`).join("")}</div>${B("poll", "Demander au crew", "", "", S.sheet.sel.length > 1 ? "" : "disabled")}`,
  joincrew: () => `${head("Rejoindre un crew")}<label class="fld">Code ou lien<input class="inp" id="code" placeholder="AB12CD34" autocomplete="off" autocapitalize="characters"></label>${B("code", "Rejoindre")}<div class="lbl">Crews publics près de toi</div><div>${[["Bar des Halles", "Bars, 34 personnes"], ["Rugby Campus", "Sport, 21 personnes"]].map(([a, b]) => row("", sq({ name: a }), a, b, B("ask", S.sheet.sel.includes(a) ? "Demandé" : "Demander", "sm g2", a))).join("")}</div>`,
  night: () => `${head(S.sheet.t)}<p class="s">S'ouvre comme dans l'app d'aujourd'hui.</p>`,
  quit: () => `${head(`Quitter ${esc(S.crews.find((c) => c.id === S.page).name)}${Q}`)}<div class="r">${B("sheet", "Rester", "g2 f", "crewset")}${B("quit", "Quitter", "d f", S.page)}</div>`,
  place: () => `${head(`Vous êtes où${Q}`)}<div>${[["bar", "Le Petit Quai", "pin", "À 20 m"], ["home", "", "home", ""], ["friend", "", "home", ""], ["out", "", "moon", ""]].map(([k, t, i, sub]) => row("place", ic(i), k === "friend" ? "Chez quelqu'un" : placeName({ k, t }), sub, S.party.place.k === k ? ic("check") : "", k)).join("")}</div>${S.party.place.k === "friend" ? `<div class="chips" role="group" aria-label="Chez qui">${S.party.members.map((id) => `<button type="button" class="chip" data-a="host" data-v="${id}" ${press(S.party.place.t === id)}>Chez ${name(id)}</button>`).join("")}</div>` : ""}`,
  bell: () => `${head("Notifications")}${S.invite ? `<div>${row("", av("tom"), `Tom t'invite, ${S.invite.name}`, S.invite.at, B("join", "J'y suis", "sm"))}</div>` : `<p class="s">Rien de neuf.</p>`}`,
  log: () => `${head("Ce que t'as bu")}${S.log.length ? `<div>${S.log.map(([d, t], i) => row("", ic("glass"), d, t, icon("undrink", "trash", `Retirer ${d}, ${t}`, i))).join("")}</div>` : `<p class="s">Rien aujourd'hui.</p>`}`,
  other: () => `${head("Autre verre")}<div class="tools two">${DRINKS.map((t) => `<button type="button" class="tile" data-a="drink" data-v="${t}">${t}</button>`).join("")}</div>`,
  party: () => `${head(`Régler la soirée`)}<label class="fld">Nom<input class="inp" id="pname" maxlength="24" value="${esc(S.party.name)}"></label>${B("rename", "Enregistrer")}${B("leave", S.party.mine ? "Finir la soirée" : "Je pars", "o")}`,
  round: () => `${head(`Qui paye la tournée${Q}`)}<div class="faces">${["lea", ...S.party.members].map((id) => face(av(id), id === "lea" ? "Toi" : name(id), "", "round", id)).join("")}</div>`,
  pot: () => `${head("Cagnotte")}${S.party.round ? `<div>${row("", av(S.party.round), S.party.round === "lea" ? "Tu as payé une tournée" : `${name(S.party.round)} a payé une tournée`, `${n(S.party.members.length + 1, "personne")}`)}</div>` : `<p class="s">La première tournée la démarre.</p>`}${B("sheet", "Noter une tournée", "", "round")}`,
  photos: () => `${head("Photos")}<p class="s">Pas encore de photo. Elles se dévoilent demain à midi.</p>${B("photo", `${ic("camera", 20)}Ajouter une photo`)}`,
  homes: () => `${head("Rentrer")}<div>${S.party.members.map((id) => row("", av(id), name(id), "Encore de sortie")).join("")}</div>${B("home", "Je suis chez moi")}`,
  chat: () => `${head(esc(S.sheet.t))}<div class="col">${(S.msgs[S.sheet.t] ?? []).length ? S.msgs[S.sheet.t].map((m) => `<div class="pan" style="align-self:flex-end;background:#F4B33D;color:#1E2624;padding:10px 14px">${esc(m)}</div>`).join("") : `<p class="s">Pas encore de message.</p>`}</div><div class="r"><input class="inp g" id="msg" aria-label="Message" placeholder="Message" autocomplete="off">${B("send", "Envoyer", "sm")}</div>`,
  newcrew: () => { const s = S.sheet; return `${head("Nouveau crew")}<label class="fld">Nom<input class="inp" id="cname" maxlength="24" placeholder="Samedi soir" value="${esc(s.name ?? "")}" autocomplete="off"></label>${people().length ? `<div>${people().map((id) => row("sel", av(id), name(id), "", `<span class="ck">${s.sel.includes(id) ? ic("check", 18) : ""}</span>`, id, `role="checkbox" aria-checked="${s.sel.includes(id)}"`)).join("")}</div>` : ""}${B("newcrew", "Créer le crew")}`; },
  crewset: () => `${head(esc(S.crews.find((c) => c.id === S.page).name))}<div class="r"><span class="qr">${qr(84)}</span><div class="g col"><span class="h3">Faire entrer quelqu'un</span>${B("link", `${ic("link", 20)}Copier le lien`, "sm g2")}</div></div><div>${row("night", ic("bell"), "Fil du crew", "", ic("chev"), "Fil du crew")}</div>${B("sheet", "Quitter le crew", "o", "quit")}`,
};

const DRINKS = ["Demi", "Verre de vin", "Shot", "Cocktail"];
const TABS = [["night", "glass", "Soirée"], ["mates", "users", "Potes"], ["games", "dice", "Jeux"], ["bars", "pin", "Bars"], ["me", "user", "Moi"]];
const tabbar = () => `<nav class="tab" aria-label="Onglets">${TABS.map(([k, i, t]) => `<button type="button" data-a="tab" data-v="${k}" ${S.tab === k ? 'aria-current="page"' : ""}>${ic(i)}${t}</button>`).join("")}</nav>`;
const OLD = { solo: "b-nocrew", mates: "b-nocrew", crew: "d-invited", two: "f-twocrews", after: "b-nocrew" };
const shot = (file, alt) => `<div class="old"><img src="before/${file}.png" onerror="this.onerror=null;this.src='../00-baseline/today-${file}.png'" alt="${alt}"></div>`;

function render() {
  const ph = document.getElementById("ph"), focus = document.activeElement?.dataset?.a ? [document.activeElement.dataset.a, document.activeElement.dataset.v] : null, scroll = ph.querySelector(".sc")?.scrollTop ?? 0, sheetScroll = ph.querySelector(".sheet")?.scrollTop ?? 0;
  const typed = Object.fromEntries([...ph.querySelectorAll("input")].map((e) => [e.id, e.value]));
  const where = `${old}${S.tab}${S.page}${S.pill}`, kind = S.sheet?.k ?? "", toast = S.toast?.t ?? "";
  let html;
  if (old && S.tab !== "me") html = shot(S.tab === "games" ? "b-nocrew-games" : `${OLD[sit]}-${{ night: "home", mates: "crew", bars: "bars" }[S.tab]}`, "Capture de l'app actuelle dans la même situation");
  else if (S.tab === "games") html = shot("b-nocrew-games", "L'onglet Jeux ne change pas");
  else html = S.page ? crewPage() : { night, mates, bars, me }[S.tab]();
  ph.innerHTML = html + tabbar() + (S.sheet && !old ? `<div class="dim" data-a="close"></div><div class="sheet ${shown.kind !== kind ? "in" : ""}" role="dialog" aria-modal="true" aria-labelledby="sht">${SHEETS[kind]()}</div>` : "") + "";
  if (S.toast && !old) { const box = document.createElement("div"); box.className = `toast ${shown.toast !== toast ? "in" : ""}`; box.setAttribute("role", "status"); box.innerHTML = `<span class="g">${esc(S.toast.t)}</span>${S.undo ? `<button type="button" data-a="undo">Annuler</button>` : ""}`; ph.append(box); }
  if (shown.kind === kind) for (const e of ph.querySelectorAll("input")) if (typed[e.id] !== undefined) e.value = typed[e.id];
  for (const e of ph.children) if (S.sheet && !old && !e.matches(".sheet,.dim,.toast")) e.inert = true;
  const settle = () => { const box = ph.querySelector(".toast"); if (!box) return; const f = ph.getBoundingClientRect(), h = box.offsetHeight, bars = [...ph.querySelectorAll("button:not(.toast button):not(.dim),input,.keep,.dim ~ .sheet")].map((e) => e.getBoundingClientRect()).filter((q) => q.height && q.bottom > f.top && q.top < f.bottom), low = (ph.querySelector(".sheet") ?? ph.querySelector(".dock") ?? ph.querySelector(".tab")).getBoundingClientRect().top - f.top; const free = (y) => bars.every((q) => q.bottom - f.top <= y - 2 || q.top - f.top >= y + h + 2); let y = low - h - 8; while (y > 60 && !free(y)) y -= 6; box.style.top = `${y > 60 ? y : 66}px`; };
  if (shown.where === where) { const sc = ph.querySelector(".sc"); if (sc) sc.scrollTop = scroll; }
  if (shown.kind === kind && kind && !old) ph.querySelector(".sheet").scrollTop = sheetScroll;
  if (shown.kind && !kind) { quiet = performance.now() + 350; if (opener) [...ph.querySelectorAll(`[data-a="${opener[0]}"]`)].find((e) => e.dataset.v === opener[1])?.focus({ preventScroll: true }); }
  else if (shown.kind !== kind && kind && !old) ph.querySelector(".sheet [data-a=close]")?.focus({ preventScroll: true });
  else if (focus) [...ph.querySelectorAll(`[data-a="${focus[0]}"]`)].find((e) => e.dataset.v === focus[1])?.focus({ preventScroll: true });
  settle(); shown = { where, kind, toast };
  document.getElementById("sits").innerHTML = Object.entries(SITS).map(([k, [t]]) => `<button type="button" data-s="${k}" ${press(k === sit)}>${t}</button>`).join("");
  document.getElementById("v-old").setAttribute("aria-pressed", old); document.getElementById("v-new").setAttribute("aria-pressed", !old);
  const ev = []; // things other people do, so the mock-up can move on
  if (!old && S.day === "night") { if (!S.party && !S.friends.length && !S.crews.length) ev.push(["scan", "Max scanne ton QR"]); else if (S.sheet?.k === "who" && !S.party?.members.includes("jade") && S.friends.includes("max") && !S.crews.length && sit === "solo") ev.push(["scan", "Jade scanne aussi"]); if (S.party && !S.party.coming && S.party.place?.k !== "bar" && !S.sheet) ev.push(["bar", "Vous arrivez dans un bar"]); if (S.party?.wait.length) ev.push(["arrive", `${name(S.party.wait[0])} arrive`]); if (S.party && !S.party.wait.length && S.party.members.length) ev.push(["next", "Passer à demain"]); }
  document.getElementById("ev").innerHTML = ev.map(([k, t]) => `<button type="button" data-e="${k}">${t}</button>`).join("");
}
let timer, quiet = 0, tap = [-99, -99], opener = null;
let born = 0;
function say(t, undo = null) { born = performance.now(); S.toast = { t }; S.undo = undo; clearTimeout(timer); timer = setTimeout(() => { S.toast = null; S.undo = null; document.querySelector(".toast")?.remove(); }, 5000); }
const snap = () => { const c = clone({ ...S, undo: null, toast: null, sheet: null }); return () => { S = c; }; };
const askShare = () => { if (S.share === null) S.sheet = { k: "share" }; };
const tried = () => `${n(S.drinks, "verre")} ${S.drinks > 1 ? "ajoutés" : "ajouté"}`;
const val = (id) => document.getElementById(id)?.value.trim() ?? "";
const hush = () => { clearTimeout(timer); S.toast = null; S.undo = null; };
function openWho(sel = []) { hush(); S.sheet = S.account ? { k: "who", sel, day: 0 } : { k: "account" }; }
function addCrew(title, ids) { const c = { id: `c${Date.now()}`, name: title || "Samedi soir", members: ids, wait: [...ids], board: [], debt: null, past: S.day === "after" ? [["Hier", `${list(ids.map(name))} et toi`]] : [] }; S.crews.push(c); return c; }

// Leaving keeps the others' party in sight, so I can come back.
const goOut = () => { const p = S.party; S.friends = [...new Set([...S.friends, ...p.members])]; if (!p.mine) S.invite = { ...SAMEDI, no: true }; S.party = null; S.sheet = null; };
const DO = {
  tab: (v) => { S.tab = v; S.page = null; S.sheet = null; }, tonight: () => { S.tab = "night"; S.sheet = null; }, back: () => { S.page = null; }, close: () => { S.sheet = null; if (S.asked) { S.asked = false; askShare(); } }, undo: () => { const u = S.undo; u?.(); S.toast = null; S.undo = null; },
  sheet: (v) => { hush(); S.sheet = { k: v, sel: [] }; }, chat: (v) => { hush(); S.sheet = { k: "chat", t: v ? S.crews.find((c) => c.id === v).name : S.party.name }; }, who: () => openWho(), whocrew: (v) => openWho(S.crews.find((c) => c.id === v).members.filter((m) => !S.party?.members.includes(m))),
  account: () => { const b = new Date(val("birth")); if (!val("fname") || Number.isNaN(b.getTime())) return say("Il manque ton prénom ou ta date."); if ((Date.UTC(2026, 11, 19) - b) / 31557600000 < 18) return say("L'app est réservée aux adultes."); S.account = true; openWho(); },
  day: (v) => { S.sheet.day = Number(v); }, sel: (v) => { const s = S.sheet; if (s.k === "newcrew") s.name = val("cname"); s.sel = s.sel.includes(v) ? s.sel.filter((x) => x !== v) : [...s.sel, v]; },
  selcrew: (v) => { const ids = S.crews.find((c) => c.id === v).members.filter((m) => !S.party?.members.includes(m)), all = ids.every((i) => S.sheet.sel.includes(i)); S.sheet.sel = all ? S.sheet.sel.filter((x) => !ids.includes(x)) : [...new Set([...S.sheet.sel, ...ids])]; },
  invite: () => { const { sel, day } = S.sheet, u = snap(); if (day) { S.plans.push({ day: ["", "Demain", "Vendredi 25", "Samedi 26"][day], who: sel }); S.tab = "mates"; S.page = null; } else { S.party ??= { name: "Samedi soir", mine: true, members: [], wait: [] }; S.party.wait.push(...sel); S.tab = "night"; S.page = null; } S.sheet = null; say(`Invitation envoyée à ${list(sel.map(name))}`, u); },
  link: () => say("Maquette : aucun lien n'est créé"),
  join: () => { const u = snap(), nameIs = S.invite.name, own = S.party?.mine && S.party.members.length ? S.party.name : "", mates = S.party?.members ?? []; S.friends = [...new Set([...S.friends, ...mates])]; S.party = { name: nameIs, mine: false, members: ["tom", "ines"], wait: [], place: { k: "bar", t: SAMEDI.at } }; S.invite = null; S.tab = "night"; say(own ? `${own} finie, ${list(mates.map(name))} ${mates.length > 1 ? "le savent" : "le sait"}` : `${tried()} à ${nameIs}`, u); askShare(); },
  coming: () => { const u = snap(); S.party = { name: S.invite.name, mine: false, members: ["tom", "ines"], wait: [], coming: true }; S.invite = null; say("Tom et Inès savent que t'arrives", u); },
  arrived: () => { const u = snap(); S.party.coming = false; say(`${tried()} à ${S.party.name}`, u); }, decline: () => { const u = snap(); S.invite.no = true; say("Tom est au courant", u); },
  drink: (v) => { const u = snap(); S.drinks++; S.log.push([v, "22 h 15"]); S.sheet = null; say(`${v} ${v === "Pinte" ? "ajoutée" : "ajouté"}${S.party && !S.party.coming ? ` à ${S.party.name}` : ""}`, u); }, water: () => { const u = snap(); S.water++; say("Eau notée", u); },
  status: (v) => { S.status = S.status === Number(v) ? null : Number(v); if (S.invite) S.invite.no = S.status === 2; }, share: (v) => { S.share = v; S.sheet = null; }, crew: (v) => { S.page = v; S.pill = "tonight"; }, pill: (v) => { S.pill = v; }, metric: (v) => { S.metric = Number(v); }, filter: (v) => { S.filter = v; },
  here: (v) => { S.here = S.here === v ? null : v; }, settle: (v) => { const u = snap(); S.crews.find((c) => c.id === v).debt = null; say("Tom doit confirmer", u); },
  rename: () => { S.party.name = val("pname") || S.party.name; S.sheet = null; }, leave: () => { const u = snap(), own = S.party.mine; goOut(); say(own ? "Soirée finie" : "T'as quitté la soirée", u); },
  round: (v) => { const u = snap(); S.party.round = v; S.sheet = null; say(v === "lea" ? "Ta tournée est notée" : `Tournée de ${name(v)} notée`, u); }, photo: () => say("Maquette : l'appareil photo ne s'ouvre pas"), home: () => { const u = snap(), m = S.party.members; goOut(); say(`${list(m.map(name))} ${m.length > 1 ? "savent" : "sait"} que t'es chez toi`, u); },
  send: () => { const t = val("msg"); if (t) (S.msgs[S.sheet.t] ??= []).push(t); document.getElementById("msg").value = ""; setTimeout(() => document.getElementById("msg")?.focus()); }, sos: () => { S.alert = true; }, sosoff: () => { S.alert = false; S.sheet = null; say("Alerte annulée, tout le monde est prévenu"); },
  pin: (v) => { S.pins = S.pins.includes(v) ? S.pins.filter((x) => x !== v) : [...S.pins, v]; }, undrink: (v) => { quiet = performance.now() + 600; const u = snap(), [d] = S.log.splice(Number(v), 1); S.drinks--; say(`${d[0]} retiré${d[0] === "Pinte" ? "e" : ""}`, u); }, plan: (v) => { hush(); S.sheet = { k: "plan", i: Number(v) }; }, unplan: () => { const u = snap(), p = S.plans.splice(S.sheet.i, 1)[0]; S.sheet = null; say(`${list(p.who.map(name))} ${p.who.length > 1 ? "sont" : "est"} au courant`, u); },
  place: (k) => { S.party.place = { k, t: k === "bar" ? "Le Petit Quai" : "" }; if (k !== "friend") S.sheet = null; }, host: (id) => { S.party.place.t = id; S.sheet = null; }, day2: (i) => { S.week = S.week.includes(i) ? S.week.filter((x) => x !== i) : [...S.week, i]; },
  poll: () => { S.polls = S.sheet.sel.length; S.sheet = null; say("Sondage envoyé au crew"); }, code: () => say("Maquette : aucun code n'est vérifié"), ask: (v) => { if (!S.sheet.sel.includes(v)) S.sheet.sel.push(v); }, night: (v) => { hush(); S.sheet = { k: "night", t: v }; }, call: (v) => say(`Maquette : le ${v} n'est pas appelé`),
  keep: () => { const ids = S.keep, c = addCrew(val("keepname"), ids); S.keep = null; S.tab = "mates"; S.page = c.id; S.pill = "tonight"; say(`Crew créé. ${list(ids.map(name))} ${ids.length > 1 ? "doivent" : "doit"} confirmer.`); }, nokeep: () => { S.keep = null; },
  newcrew: () => { const c = addCrew(val("cname"), S.sheet.sel); S.sheet = null; S.page = c.id; S.pill = "tonight"; say("Crew créé"); }, quit: (v) => { const u = snap(); const c = S.crews.find((x) => x.id === v); S.crews = S.crews.filter((x) => x.id !== v); S.friends = [...new Set([...S.friends])]; S.page = null; S.sheet = null; S.filter = "all"; say(`T'as quitté ${c.name}`, u); },
};
const EVENTS = {
  bar: () => { const u = snap(); S.party.place = { k: "bar", t: "Le Petit Quai" }; say("Le Petit Quai, noté tout seul", u); },
  scan: () => { const id = S.friends.includes("max") ? "jade" : "max", open = S.sheet?.k === "who"; S.account = true; S.friends.push(id); S.out[id] = 1; S.party ??= { name: "Samedi soir", mine: true, members: [], wait: [], place: { ...S.where } }; S.party.members.push(id); S.tab = "night"; S.page = null; say(`${name(id)} est là`); if (open) S.asked = true; else { S.sheet = null; askShare(); } }, // the QR stays up for the next person
  arrive: () => { const id = S.party.wait.shift(); S.party.members.push(id); S.out[id] ??= 0; say(`${name(id)} est là`); askShare(); },
  next: () => { hush(); const m = S.party.members, known = S.crews.some((c) => m.every((x) => c.members.includes(x))); S.past.unshift(["Hier", list(m.map(name)), mine()]); S.friends = [...new Set([...S.friends, ...m])]; Object.assign(S, { day: "after", keep: known ? null : [...m], party: null, invite: null, drinks: 0, water: 0, out: {}, tab: "night", page: null, sheet: null, here: null }); },
};
document.addEventListener("click", (e) => {
  const h = e.target.closest("[data-hold]"); if (h && e.detail === 0 && !h.disabled) return act(h); // keyboard and screen readers
  const b = e.target.closest("[data-a],[data-s],[data-e],#v-old,#v-new"); if (!b || b.disabled) return;
  if (b.dataset.a && e.detail && performance.now() < quiet && Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) < 30) return; // the second half of a double tap, after a sheet closed
  tap = [e.clientX, e.clientY];
  if (b.dataset.a === "undo" && e.detail && performance.now() < born + 500) return; // aimed at what was there before the message
  if (b.dataset.a && !S.sheet) opener = [b.dataset.a, b.dataset.v];
  if (b.dataset.s) { sit = b.dataset.s; const tab = S.tab; S = SITS[sit][1](); S.tab = tab; clearTimeout(timer); }
  else if (b.dataset.e) EVENTS[b.dataset.e](); else if (b.id === "v-old") old = true; else if (b.id === "v-new") old = false; else DO[b.dataset.a](b.dataset.v);
  render();
});
const act = (b) => { DO[b.dataset.hold](); render(); };
let held; // cancelling an alert takes a one-second hold
document.addEventListener("pointerdown", (e) => { const b = e.target.closest("[data-hold]"); if (b && !b.disabled) { b.classList.add("on"); held = setTimeout(() => act(b), 1000); } });
for (const t of ["pointerup", "pointercancel"]) document.addEventListener(t, () => { clearTimeout(held); document.querySelector("[data-hold].on")?.classList.remove("on"); });
document.addEventListener("contextmenu", (e) => { if (e.target.closest("[data-hold]")) e.preventDefault(); });
for (const t of ["wheel", "touchmove"]) document.addEventListener(t, () => { if (S.toast && !old) document.querySelector(".toast")?.classList.add("gone"); }, { passive: true }); // scrolled away: the message leaves rather than slide under a finger
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && S.sheet) { DO.close(); render(); }
  if (e.key === "Tab" && S.sheet && !old) { const f = [...document.querySelectorAll(".sheet button:not([disabled]),.sheet input")], i = f.indexOf(document.activeElement); if (i < 0 || (e.shiftKey ? i === 0 : i === f.length - 1)) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0]?.focus(); } } if (e.key === "Enter" && e.target.id === "msg") { DO.send(); render(); } });
render();
}
