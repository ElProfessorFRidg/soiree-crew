/**
 * N-30, QOL-05: the page an invite link opens in a browser. Its copy lives here,
 * in both languages, like the app's catalogues; the language follows the browser.
 */
const copy = {
  fr: {
    title: (crew: string) => `Rejoins ${crew} sur Soirée Crew`,
    party: (host: string, party: string) => `${host} t'invite : ${party}`,
    going: (n: number) => (n === 1 ? "1 personne y est" : `${n} personnes y sont`),
    members: (n: number) => (n === 1 ? "1 membre" : `${n} membres`),
    open: "Ouvrir dans l'app",
    code: "Ou touche Rejoindre dans l'app et tape ce code :",
    noApp: "Pas encore l'app ? Demande le lien d'installation à qui t'a envoyé ce lien.",
    expired: "Cette invitation n'existe plus. Demande un nouveau lien.",
  },
  en: {
    title: (crew: string) => `Join ${crew} on Soirée Crew`,
    party: (host: string, party: string) => `${host} invites you: ${party}`,
    going: (n: number) => (n === 1 ? "1 person is there" : `${n} people are there`),
    members: (n: number) => (n === 1 ? "1 member" : `${n} members`),
    open: "Open in the app",
    code: "Or tap Join in the app and type this code:",
    noApp: "No app yet? Ask whoever sent you this link for the install link.",
    expired: "This invite is gone. Ask for a new link.",
  },
};

export type InviteLanguage = keyof typeof copy;

export function pickLanguage(acceptLanguage: string | undefined): InviteLanguage {
  const first = (acceptLanguage ?? "").split(",")[0]?.trim().toLowerCase() ?? "";
  return first.startsWith("fr") ? "fr" : "en";
}

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function page(language: InviteLanguage, title: string, body: string): string {
  return `<!doctype html>
<html lang="${language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escape(title)}</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #1E2624; color: #F1EEE6; font: 16px/1.5 system-ui, sans-serif; }
  main { max-width: 360px; padding: 24px; display: grid; gap: 14px; }
  h1 { font-size: 26px; line-height: 1.15; margin: 0; }
  a.button { display: block; text-align: center; padding: 16px; border-radius: 14px; background: #F2B33D; color: #1E2624; font-weight: 700; text-decoration: none; }
  code { font-size: 24px; letter-spacing: 3px; font-weight: 700; }
  p { margin: 0; color: #B8B2A6; }
</style>
</head>
<body><main>${body}</main></body>
</html>`;
}

export function invitePage(
  language: InviteLanguage,
  /** `host`: who invites to a party. Null for an invite to a crew. */
  invite: { code: string; crewName: string; members: number; host: string | null; serverUrl: string } | null,
): string {
  const t = copy[language];
  if (!invite) return page(language, t.expired, `<h1>${escape(t.expired)}</h1>`);
  const deepLink = `soireecrew://join?code=${encodeURIComponent(invite.code)}&server=${encodeURIComponent(invite.serverUrl)}`;
  const title = invite.host === null ? t.title(invite.crewName) : t.party(invite.host, invite.crewName);
  return page(
    language,
    title,
    `<h1>${escape(title)}</h1>
<p>${escape(invite.host === null ? t.members(invite.members) : t.going(invite.members))}</p>
<a class="button" href="${escape(deepLink)}">${escape(t.open)}</a>
<p>${escape(t.code)}</p>
<code>${escape(invite.code)}</code>
<p>${escape(t.noApp)}</p>`,
  );
}

const referralCopy = {
  fr: {
    title: (name: string) => `Ajoute ${name} sur Soirée Crew`,
    open: "Ouvrir dans l'app",
    body: "L'app envoie ta demande d'ami. Il ne restera qu'à l'accepter de l'autre côté.",
    noApp: "Pas encore l'app ? Demande le lien d'installation à qui t'a envoyé ce lien.",
    expired: "Ce lien ne marche plus. Demande-en un nouveau.",
  },
  en: {
    title: (name: string) => `Add ${name} on Soirée Crew`,
    open: "Open in the app",
    body: "The app sends your friend request. Then it only needs accepting on the other side.",
    noApp: "No app yet? Ask whoever sent you this link for the install link.",
    expired: "This link no longer works. Ask for a new one.",
  },
};

/** O-43: the page a personal referral link opens; the app turns it into a friend request. */
export function referralPage(language: InviteLanguage, referral: { code: string; name: string; serverUrl: string } | null): string {
  const t = referralCopy[language];
  if (!referral) return page(language, t.expired, `<h1>${escape(t.expired)}</h1>`);
  const deepLink = `soireecrew://befriend?code=${encodeURIComponent(referral.code)}&server=${encodeURIComponent(referral.serverUrl)}`;
  const title = t.title(referral.name);
  return page(
    language,
    title,
    `<h1>${escape(title)}</h1>
<p>${escape(t.body)}</p>
<a class="button" href="${escape(deepLink)}">${escape(t.open)}</a>
<p>${escape(t.noApp)}</p>`,
  );
}
