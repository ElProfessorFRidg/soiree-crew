// Amounts are integers in minor units (cents) with their currency code (PREF-06). No floats ever
// reach a balance: remainders are spread one cent at a time, so the shares always add up.

export type Split = (
  | { kind: "equal"; members: readonly string[] }
  | { kind: "shares"; shares: Readonly<Record<string, number>> }
  | { kind: "amounts"; amounts: Readonly<Record<string, number>> }
  | { kind: "percent"; percent: Readonly<Record<string, number>> }
) & {
  /** Who takes the leftover cents changes with the expense. Absent on older expenses: they may be repaid, so their shares never move. */
  turns?: true;
};

export interface Expense {
  id: string;
  payerId: string;
  amount: number;
  currency: string;
  split: Split;
}

export interface Repayment {
  fromId: string;
  toId: string;
  amount: number;
  currency: string;
}

export interface Transfer {
  fromId: string;
  toId: string;
  amount: number;
}

export class SplitError extends Error {}

/** The same number for the same id on every phone and on the server (FNV-1a). */
function hashOf(id: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}

/** Spreads `total` over weights; the cents left by rounding go to the largest remainders, ties by id from `start` on. */
function apportion(total: number, weights: Readonly<Record<string, number>>, start = 0): Record<string, number> {
  const entries = Object.entries(weights).filter(([, w]) => w > 0);
  const sum = entries.reduce((s, [, w]) => s + w, 0);
  if (!entries.length || sum <= 0) throw new SplitError("empty_split");
  const raw = entries.map(([id, w]) => ({ id, exact: (total * w) / sum }));
  const result: Record<string, number> = {};
  let assigned = 0;
  for (const r of raw) {
    result[r.id] = Math.floor(r.exact);
    assigned += result[r.id]!;
  }
  const ids = raw.map((r) => r.id).sort((a, b) => a.localeCompare(b));
  const rank = new Map(ids.map((id, i) => [id, (i + ids.length - (start % ids.length)) % ids.length]));
  const order = [...raw].sort((a, b) => b.exact - Math.floor(b.exact) - (a.exact - Math.floor(a.exact)) || rank.get(a.id)! - rank.get(b.id)!);
  for (let i = 0; assigned < total; i = (i + 1) % order.length) {
    result[order[i]!.id]! += 1;
    assigned += 1;
  }
  return result;
}

/** Who owes how much of one expense (N-19: equal, shares, amounts, percentages). */
export function shares(expense: Expense): Record<string, number> {
  if (!Number.isInteger(expense.amount) || expense.amount <= 0) throw new SplitError("invalid_amount");
  const split = expense.split;
  const start = split.turns ? hashOf(expense.id) : 0;
  switch (split.kind) {
    case "equal":
      return apportion(expense.amount, Object.fromEntries(split.members.map((id) => [id, 1])), start);
    case "shares":
      return apportion(expense.amount, split.shares, start);
    case "percent": {
      const total = Object.values(split.percent).reduce((s, p) => s + p, 0);
      if (Math.abs(total - 100) > 0.001) throw new SplitError("percent_not_100");
      return apportion(expense.amount, split.percent, start);
    }
    case "amounts": {
      const total = Object.values(split.amounts).reduce((s, a) => s + a, 0);
      if (total !== expense.amount) throw new SplitError("amounts_mismatch");
      return { ...split.amounts };
    }
  }
}

/** Net balance per member in one currency: positive means the group owes them. */
export function balances(expenses: readonly Expense[], repayments: readonly Repayment[], currency: string): Record<string, number> {
  const balance: Record<string, number> = {};
  const add = (id: string, amount: number) => {
    balance[id] = (balance[id] ?? 0) + amount;
  };
  for (const expense of expenses) {
    if (expense.currency !== currency) continue;
    add(expense.payerId, expense.amount);
    for (const [id, owed] of Object.entries(shares(expense))) add(id, -owed);
  }
  for (const r of repayments) {
    if (r.currency !== currency) continue;
    add(r.fromId, r.amount);
    add(r.toId, -r.amount);
  }
  return balance;
}

/** Ten of the currency's smallest coin are nobody's debt: 0.10 EUR, 10 JPY. */
const DUST_COINS = 10;

/**
 * That small change in stored units. Every amount is in hundredths, so ten yen are 1000 of them;
 * a currency with three decimals is stored, and rounded, in hundredths too.
 */
function dust(currency: string): number {
  const digits = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  return DUST_COINS * 10 ** Math.max(0, 2 - digits);
}

/** Nothing worth asking for: a few cents left by rounding. They stay in the balance and count in the next debt. */
export function isSettled(balance: number, currency: string): boolean {
  return Math.abs(balance) <= dust(currency);
}

/** What someone is asked for (negative) or will get (positive): their transfers, so a total never says more than the list. */
export function amountDue(transfers: readonly Transfer[], userId: string): number {
  return transfers.reduce((sum, t) => sum + (t.toId === userId ? t.amount : 0) - (t.fromId === userId ? t.amount : 0), 0);
}

/**
 * Transfers that settle the balances (O-70 "minimum number of transfers"). Greedy on the largest
 * debtor and creditor: at most n - 1 transfers, and an exact match is used first so pairs that
 * cancel out settle in one transfer. Transfers of a few cents are left out.
 */
export function settle(balance: Readonly<Record<string, number>>, currency: string): Transfer[] {
  const debtors = Object.entries(balance)
    .filter(([, v]) => v < 0)
    .map(([id, v]) => ({ id, amount: -v }));
  const creditors = Object.entries(balance)
    .filter(([, v]) => v > 0)
    .map(([id, v]) => ({ id, amount: v }));
  const transfers: Transfer[] = [];

  // Exact matches first: one transfer clears two people.
  for (const debtor of debtors) {
    const match = creditors.find((c) => c.amount === debtor.amount && c.amount > 0);
    if (match && debtor.amount > 0) {
      transfers.push({ fromId: debtor.id, toId: match.id, amount: debtor.amount });
      match.amount = 0;
      debtor.amount = 0;
    }
  }
  for (;;) {
    const debtor = debtors.filter((d) => d.amount > 0).sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id))[0];
    const creditor = creditors.filter((c) => c.amount > 0).sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id))[0];
    if (!debtor || !creditor) break;
    const amount = Math.min(debtor.amount, creditor.amount);
    transfers.push({ fromId: debtor.id, toId: creditor.id, amount });
    debtor.amount -= amount;
    creditor.amount -= amount;
  }
  return transfers.filter((t) => !isSettled(t.amount, currency));
}

/** N-18: one round as the rotation sees it. */
export interface RoundRecord {
  payerId: string;
  /** Who got a drink, the payer included when they had one. */
  memberIds: readonly string[];
  /** The night it was bought on: "nights since" counts the crew's nights with at least one round. */
  partyId: string;
  at: number;
}

export interface RotationStanding {
  userId: string;
  /** Drinks bought for others minus drinks received in others' rounds: all of tonight's, and what the last nights may weigh. */
  balance: number;
  /** Nights since this person last paid a round: 0 tonight, null if they never did. */
  nightsSincePaid: number | null;
}

export interface RoundRotation {
  /** Who pays the coming rounds, one turn per person present; someone far behind can come twice. */
  order: string[];
  /** One line per person present, in the order they were given. */
  standings: RotationStanding[];
}

/** Nights with rounds, before tonight, that still count in the rotation. */
const PAST_NIGHTS = 5;

/**
 * N-18 fair rotation. Everyone keeps a balance of drinks: a round adds one per other member to its
 * payer and takes one from each member it served. The lowest balance pays next. Tonight counts in
 * full; the last nights weigh one round at most between two people, so a past costs one turn and
 * never a whole evening. Ties go to whoever paid fewer rounds tonight, then to the lowest past, then
 * to whoever paid longest ago (never first), then by id so the answer is stable. The order is a
 * simulation: each predicted turn is a round for everyone present. Drinks are counted, not money: a
 * crew takes rounds in turns, and amounts come in several currencies.
 */
export function roundRotation(present: readonly string[], history: readonly RoundRecord[], tonightId: string): RoundRotation {
  const people = [...new Set(present)];
  const sorted = [...history].sort((a, b) => a.at - b.at);
  const nights: string[] = [];
  for (const round of sorted) if (!nights.includes(round.partyId)) nights.push(round.partyId);
  if (!nights.includes(tonightId)) nights.push(tonightId);
  const tonight = nights.indexOf(tonightId);

  const stats = new Map<string, { tonight: number; past: number; paidTonight: number; lastPaidAt: number | null; lastNight: number | null }>();
  const stat = (id: string) => {
    let s = stats.get(id);
    if (!s) stats.set(id, (s = { tonight: 0, past: 0, paidTonight: 0, lastPaidAt: null, lastNight: null }));
    return s;
  };
  for (const id of people) stat(id);
  for (const round of sorted) {
    const night = nights.indexOf(round.partyId);
    const served = [...new Set(round.memberIds)].filter((id) => id !== round.payerId);
    const payer = stat(round.payerId);
    payer.lastPaidAt = round.at;
    payer.lastNight = night;
    if (night === tonight) payer.paidTonight += 1;
    else if (night > tonight || night < tonight - PAST_NIGHTS) continue;
    const when = night === tonight ? "tonight" : "past";
    payer[when] += served.length;
    for (const id of served) stat(id)[when] -= 1;
  }

  // From a round behind to one drink ahead: two people are then never more than one round apart,
  // which is what makes the past worth a single turn.
  const others = Math.max(0, people.length - 1);
  const balanceOf = (s: { tonight: number; past: number }) => s.tonight + Math.min(1, Math.max(-others, s.past));

  const standings = people.map((userId) => {
    const s = stat(userId);
    return { userId, balance: balanceOf(s), nightsSincePaid: s.lastNight === null ? null : Math.max(0, tonight - s.lastNight) };
  });

  // Each predicted turn counts as paid after everything real, in the order it would happen.
  const sim = new Map(people.map((id) => [id, { ...stat(id) }]));
  const latest = sorted.length ? sorted[sorted.length - 1]!.at : 0;
  const order: string[] = [];
  for (let turn = 0; turn < people.length; turn++) {
    const next = [...sim.entries()].sort(
      ([a, x], [b, y]) =>
        balanceOf(x) - balanceOf(y) ||
        x.paidTonight - y.paidTonight ||
        x.past - y.past ||
        (x.lastPaidAt ?? -Infinity) - (y.lastPaidAt ?? -Infinity) ||
        a.localeCompare(b),
    )[0]![0];
    order.push(next);
    for (const [id, s] of sim) s.tonight += id === next ? others : -1;
    const payer = sim.get(next)!;
    payer.paidTonight += 1;
    payer.lastPaidAt = latest + turn + 1;
  }
  return { order, standings };
}

/**
 * N-19: a typed exchange rate, "1 unit of the expense currency = this many units of the pool
 * currency", normalised to a plain decimal string ("0,0061" -> "0.0061"). Null when it is not a
 * positive number with at most 9 digits on each side. The rate stays a string so no float is stored.
 */
export function parseRate(input: string): string | null {
  const cleaned = input.replace(/[\s  ]/g, "").replace(",", ".");
  const match = /^(\d{1,9})(?:\.(\d{1,9}))?$/.exec(cleaned);
  if (!match) return null;
  const whole = match[1]!.replace(/^0+(?=\d)/, "");
  const frac = (match[2] ?? "").replace(/0+$/, "");
  if (/^0*$/.test(whole + frac)) return null;
  return frac ? `${whole}.${frac}` : whole;
}

/**
 * N-19: an amount in minor units converted at a typed rate, rounded half up to the minor unit.
 * Integer arithmetic only: every amount in the app is in hundredths of its currency, so the
 * conversion is amount x rate whatever the two currencies are.
 */
export function convertAmount(amount: number, rate: string): number {
  const normalised = parseRate(rate);
  if (normalised === null || !Number.isInteger(amount) || amount < 0) throw new SplitError("invalid_rate");
  const [whole, frac = ""] = normalised.split(".");
  const scale = 10n ** BigInt(frac.length);
  const numerator = BigInt(amount) * BigInt(`${whole}${frac}`);
  return Number((numerator * 2n + scale) / (2n * scale));
}

/**
 * N-19: the same expense in the pool's currency, for balances. Splits by amounts were typed in the
 * expense currency, so they become weights: the converted total is spread in the same proportions
 * and still adds up to the cent.
 */
export function inPoolCurrency(expense: Expense, poolCurrency: string, poolAmount: number | null): Expense {
  if (poolAmount === null || expense.currency === poolCurrency) return expense;
  const split: Split =
    expense.split.kind === "amounts" ? { kind: "shares", shares: expense.split.amounts, ...(expense.split.turns ? { turns: true } : {}) } : expense.split;
  return { ...expense, amount: poolAmount, currency: poolCurrency, split };
}

/** Parses a typed amount in the user's locale ("12,50" or "12.50") into minor units. */
export function parseAmount(input: string, fractionDigits = 2): number | null {
  const cleaned = input.replace(/[\s  ]/g, "").replace(",", ".");
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  const [whole, frac = ""] = cleaned.split(".");
  return Number(whole) * 10 ** fractionDigits + Number((frac + "00").slice(0, fractionDigits));
}

/** Formats minor units for display; large amounts keep their grouping (O-70 "large amounts displayed correctly"). */
export function formatMoney(amount: number, currency: string, locale: string): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(amount / 100);
}
