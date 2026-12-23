// Greyscale wireframes: three structures, same people, same figures, same 390 x 844 screen.
// Usage: node build.mjs   (writes a/index.html, b/index.html, c/index.html)
import { readFileSync, writeFileSync } from "node:fs"; import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const icons = JSON.parse(readFileSync(join(here, "../../../icons.json"), "utf8")).icons;
const inner = (n) => { const v = icons[n]; if (!v) throw new Error(`icon ${n}`); return typeof v === "string" ? v : Array.isArray(v) ? v.join("") : (v.svg ?? v.body ?? v.d); };
const ic = (n, s = 22) => { const v = inner(n); return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${v.startsWith("<") ? v : `<path d="${v}"/>`}</svg>`; };
const css = `@font-face{font-family:AB;src:url(../../../../../apps/mobile/assets/fonts/Archivo-Body.ttf)}@font-face{font-family:AS;src:url(../../../../../apps/mobile/assets/fonts/Archivo-Bold.ttf)}@font-face{font-family:AT;src:url(../../../../../apps/mobile/assets/fonts/Archivo-Title.ttf)}@font-face{font-family:AN;src:url(../../../../../apps/mobile/assets/fonts/Archivo-Numeral.ttf)}*{box-sizing:border-box;margin:0}body{background:#bdbdbd;font-family:AB,system-ui,sans-serif;color:#111;padding:28px;display:flex;gap:28px;width:max-content}
.ph{width:390px;height:844px;background:#fff;overflow:hidden;position:relative;display:flex;flex-direction:column}
.sc{flex:1;overflow:hidden;padding:52px 20px 16px;display:flex;flex-direction:column;gap:14px}
h1{font-family:AT;font-size:31px;font-weight:400;line-height:1.05}h2{font-family:AS;font-weight:400;font-size:15px;color:#444}.big{font-family:AN;font-size:116px;line-height:.82}.mid{font-family:AN;font-size:60px;line-height:.85}
.s{font-size:13px;color:#5a5a5a;line-height:1.35}.b{font-family:AS;font-size:16px}
.btn{min-height:52px;border-radius:14px;background:#222;color:#fff;font-family:AS;font-size:16px;display:flex;align-items:center;justify-content:center;gap:8px;padding:0 16px;flex:1}.sc>.btn,.sheet>.btn{flex:none}.btn.g{background:#e2e2e2;color:#111}.btn.xl{min-height:72px;font-size:19px}.btn.sm{min-height:44px;font-size:14px;flex:none}
.r{display:flex;align-items:center;gap:12px}.g{flex:1;min-width:0}.row{display:flex;align-items:center;gap:12px;min-height:60px;border-bottom:1px solid #ddd}
.av{width:44px;height:44px;border-radius:50%;background:#cfcfcf;display:flex;align-items:center;justify-content:center;font-weight:800;flex:none}.av.d{background:none;border:2px dashed #888}.av.k{background:#222;color:#fff}.av.sq{border-radius:12px}
.card{background:#f0f0f0;border-radius:18px;padding:16px;display:flex;flex-direction:column;gap:12px}
.chip{min-height:40px;padding:0 14px;border-radius:99px;background:#e6e6e6;font-weight:600;font-size:14px;display:inline-flex;align-items:center;gap:6px;flex:none}.chip.on{background:#222;color:#fff}
.tab{display:flex;border-top:1px solid #ccc;padding:8px 4px 26px}.tab div{flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;font-size:11px;font-weight:600;color:#777}.tab .on{color:#111}
.sheet{position:absolute;left:0;right:0;bottom:0;background:#fff;border-radius:24px 24px 0 0;padding:14px 20px 30px;display:flex;flex-direction:column;gap:10px;box-shadow:0 0 0 999px rgba(0,0,0,.45)}
.qr{width:112px;height:112px;background:repeating-conic-gradient(#222 0 25%,#fff 0 50%) 0/16px 16px;border:8px solid #fff;outline:1px solid #ccc;flex:none}.qr.l{width:230px;height:230px;align-self:center}
.ck{width:26px;height:26px;border-radius:50%;border:2px solid #999;flex:none}.ck.on{background:#222;border-color:#222}.push{margin-top:auto}.bub{background:#f0f0f0;border-radius:14px;padding:10px 14px;align-self:flex-start;font-size:15px;max-width:80%}.bub.me{align-self:flex-end;background:#222;color:#fff}`;
const av = (l, c = "") => `<div class="av ${c}">${l}</div>`;
const tabs = (list, on) => `<div class="tab">${list.map(([i, t]) => `<div class="${t === on ? "on" : ""}">${ic(i)}${t}</div>`).join("")}</div>`;
const row = (left, title, sub, right = "") => `<div class="row">${left}<div class="g"><div class="b">${title}</div>${sub ? `<div class="s">${sub}</div>` : ""}</div>${right}</div>`;
const person = (n, sub, right) => row(av(n[0]), n, sub, right);
const btn = (t, c = "", i) => `<div class="btn ${c}">${i ? ic(i) : ""}${t}</div>`;
const ph = (body, tab = "") => `<div class="ph">${body}${tab}</div>`;
const page = (screens) => `<!doctype html><meta charset="utf-8"><title>Wireframe</title><style>${css}</style>${screens.join("")}`;
const I = { drink: "beer", people: "crew", dice: "game", pin: "pin", me: "me", plus: "plus", water: "water", qr: "qr", chat: "chat", search: "search", gear: "settings", link: "link" };
for (const k of Object.keys(I)) if (!icons[I[k]]) { const alt = { beer: ["pint", "drink", "glass", "party"], crew: ["users", "people"], game: ["dice", "games"], pin: ["map", "bars"], me: ["user", "profile"], water: ["drop"], qr: ["scan"], chat: ["message"], settings: ["gear", "cog"], link: ["share"], search: ["search"], plus: ["add"] }[I[k]] ?? []; I[k] = alt.find((a) => icons[a]) ?? Object.keys(icons)[0]; }
const drinks = `${btn("Encore une pinte", "xl", I.plus)}<div class="r">${btn("Eau", "g", I.water)}${btn("Autre", "g", I.drink)}</div>`;

// A. The night first: the drink screen stays home, people sit right under the figure.
const TA = [[I.drink, "Soirée"], [I.people, "Potes"], [I.dice, "Jeux"], [I.pin, "Bars"], [I.me, "Moi"]];
const A = [
  ph(`<div class="sc"><h1>Ce soir</h1><div class="r" style="align-items:flex-end"><div class="big">0,63</div><div class="b">g/L</div></div><div class="row" style="border:0">${av("+", "d")}<div class="g b">T'es avec qui ?</div></div>${drinks}<div class="s">2 verres, 0 verre d'eau</div></div>`, tabs(TA, "Soirée")),
  ph(`<div class="sc"><h1>Ce soir</h1><div class="r" style="align-items:flex-end"><div class="big">0,63</div><div class="b">g/L</div></div><div class="card"><div class="r"><div class="r" style="gap:4px">${av("T")}${av("I")}</div><div class="g"><div class="b">Samedi</div><div class="s">Tom et Inès y sont</div></div></div><div class="r">${btn("J'y suis")}${btn("Pas ce soir", "g")}</div></div><div class="r">${av("M")}<div class="g b">Max est de sortie</div>${av("+", "d")}</div>${drinks}</div>`, tabs(TA, "Soirée")),
  ph(`<div class="sc"><h1>Ce soir</h1><div class="big">0,63</div></div><div class="sheet"><h1 style="font-size:24px">Avec qui ?</h1><div class="r"><div class="qr"></div><div class="g" style="display:flex;flex-direction:column;gap:8px"><div class="b">Fais scanner</div>${btn("Envoyer le lien", "g sm", I.link)}</div></div>${row(av("LQ", "sq"), "Les Quais", "Tom, Inès, Sam", '<div class="ck"></div>')}${person("Max", "", '<div class="ck on"></div>')}${person("Jade", "", '<div class="ck on"></div>')}${person("Hugo", "", '<div class="ck"></div>')}${btn("Inviter 2 personnes", "xl")}</div>`),
  ph(`<div class="sc"><div class="r"><h1 class="g">Potes</h1>${ic(I.chat)}${ic(I.search)}</div><div class="r">${btn("Je sors")}${btn("Peut-être", "g")}${btn("Non", "g")}</div><h2>De sortie</h2><div>${row(`<div class="r" style="gap:4px">${av("T")}${av("I")}</div>`, "Samedi", "Tom, Inès", btn("J'y suis", "sm"))}${person("Hugo", "3 verres")}${person("Max", "2 verres")}</div><h2>Crews</h2><div>${row(av("LQ", "sq"), "Les Quais", "4 personnes, 2 de sortie")}${row(av("BI", "sq"), "BDE Info", "3 personnes, 1 de sortie")}${row(av("+", "d sq"), "Nouveau crew", "")}</div></div>`, tabs(TA, "Potes")),
];

// B. People first: one list for everybody, me included. A crew is a filter kept across the app.
const TB = [[I.people, "Ce soir"], [I.pin, "Carte"], [I.dice, "Jeux"], [I.me, "Moi"]];
const filt = (on, crews = true) => `<div class="r" style="gap:8px">${["Tous", ...(crews ? ["Les Quais", "BDE Info"] : [])].map((t) => `<div class="chip ${t === on ? "on" : ""}">${t}</div>`).join("")}<div class="chip">${ic(I.plus, 18)}</div></div>`;
const dock = `<div style="padding:10px 20px;border-top:1px solid #ddd" class="r">${btn("Pinte", "xl", I.plus)}<div class="btn g xl" style="flex:none;width:72px">${ic(I.water)}</div><div class="btn g xl" style="flex:none;width:72px">${ic(I.drink)}</div></div>`;
const meRow = `<div class="row" style="min-height:92px">${av("L", "k")}<div class="g"><div class="b">Toi</div><div class="s">2 verres</div></div><div class="mid">0,63</div><div class="s">g/L</div></div>`;
const B = [
  ph(`<div class="sc">${filt("Tous", false)}<h1>Ce soir</h1><div>${meRow}${row(av("+", "d"), "Ajouter quelqu'un", "")}</div></div>${dock}`, tabs(TB, "Ce soir")),
  ph(`<div class="sc">${filt("Tous")}<h1>Ce soir</h1><div>${meRow}</div><div class="card" style="gap:4px"><div class="r"><div class="g b">Samedi</div>${btn("J'y suis", "sm")}</div>${person("Tom", "2 verres")}${person("Inès", "1 verre")}</div><div>${person("Hugo", "3 verres")}${person("Max", "2 verres")}</div></div>${dock}`, tabs(TB, "Ce soir")),
  ph(`<div class="sc"><div class="r"><h1 class="g">Ajouter</h1>${ic(I.qr)}${ic(I.link)}</div><div class="r"><div class="chip on">Max</div><div class="chip on">Jade</div></div><div class="card" style="padding:14px" ><div class="s">Un prénom</div></div><h2>Souvent avec toi</h2><div>${person("Tom", "", '<div class="ck"></div>')}${person("Max", "", '<div class="ck on"></div>')}${person("Jade", "", '<div class="ck on"></div>')}${person("Hugo", "", '<div class="ck"></div>')}${person("Inès", "", '<div class="ck"></div>')}</div><div class="r push">${btn("Ajouter 2 personnes", "xl")}</div></div>`),
  ph(`<div class="sc">${filt("Les Quais")}<div class="r"><h1 class="g">Les Quais</h1>${ic(I.chat)}${ic(I.gear)}</div><div>${meRow}${person("Tom", "2 verres, Samedi")}${person("Inès", "1 verre, Samedi")}${person("Sam", "Pas de sortie")}</div><h2>Ce mois-ci</h2><div>${row('<div class="b">1</div>', "Tom", "4 soirées")}${row('<div class="b">2</div>', "Toi", "3 soirées")}</div></div>${dock}`, tabs(TB, "Ce soir")),
];

// C. A thread per night: nights and crews share one list, a crew is a thread that never ends.
const TC = [[I.chat, "Soirées"], [I.dice, "Jeux"], [I.pin, "Bars"], [I.me, "Moi"]];
const comp = `<div style="padding:10px 14px 28px;border-top:1px solid #ddd" class="r">${btn("Pinte", "", I.plus)}<div class="btn g" style="flex:none;width:56px">${ic(I.water)}</div><div class="btn g" style="flex:2;justify-content:flex-start;font-weight:500;color:#666">Message</div></div>`;
const C = [
  ph(`<div class="sc"><div class="r"><div class="g"><h1>Ce soir</h1><div class="s">Juste toi</div></div><div class="mid">0,63</div></div><div class="s" style="text-align:center">21 h 05</div><div class="bub me">Pinte</div><div class="s" style="text-align:center">21 h 50</div><div class="bub me">Pinte</div><div class="card push"><div class="b">Faire entrer quelqu'un</div><div class="r">${btn("QR", "g", I.qr)}${btn("Lien", "g", I.link)}</div></div></div>${comp}`),
  ph(`<div class="sc"><div class="r"><h1 class="g">Soirées</h1>${ic(I.plus)}</div><div>${row(av("L", "k"), "Ce soir", "Toi, 2 verres", '<div class="b">0,63</div>')}${row(av("S"), "Samedi", "Inès : on est au fond", btn("J'y suis", "sm"))}${row(av("H"), "Intégration", "Hugo a pris une pinte")}</div><h2>Crews</h2><div>${row(av("LQ", "sq"), "Les Quais", "Sam : vous êtes où")}${row(av("BI", "sq"), "BDE Info", "Jade : photo")}</div><h2>Avant</h2><div>${row(av("V"), "Vendredi", "Toi, Max")}</div></div>`, tabs(TC, "Soirées")),
  ph(`<div class="sc"><div class="r"><h1 class="g">Ce soir</h1>${ic(I.search)}</div><div class="qr l"></div><div class="b" style="text-align:center">Scanne pour entrer</div>${btn("Envoyer le lien", "g sm", I.link)}<h2>Ou ajoute</h2><div class="r" style="gap:14px">${["Tom", "Max", "Jade", "Hugo"].map((n) => `<div style="text-align:center">${av(n[0])}<div class="s">${n}</div></div>`).join("")}</div><div>${row(av("LQ", "sq"), "Les Quais", "Tout le crew")}${row(av("BI", "sq"), "BDE Info", "Tout le crew")}</div></div>`),
  ph(`<div class="sc"><div class="r"><div class="g"><h1>Les Quais</h1><div class="s">Tom, Inès, Sam, toi</div></div>${ic(I.gear)}</div><div class="r" style="gap:8px"><div class="chip on">Fil</div><div class="chip">Classement</div><div class="chip">Cagnotte</div></div><div class="card"><div class="r"><div class="g"><div class="b">Samedi</div><div class="s">Tom et Inès y sont</div></div>${btn("J'y suis", "sm")}</div></div><div class="bub">Sam : vous êtes où</div><div class="bub">Inès : on est au fond</div><div class="bub me">J'arrive</div></div>${comp}`),
];
for (const [k, s] of Object.entries({ a: A, b: B, c: C })) writeFileSync(join(here, k, "index.html"), page(s));
console.log("icons", I);
