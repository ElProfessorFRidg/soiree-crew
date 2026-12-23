import { describe, expect, it } from "vitest";
import {
  amountDue,
  balances,
  convertAmount,
  formatMoney,
  inPoolCurrency,
  isSettled,
  parseAmount,
  parseRate,
  roundRotation,
  settle,
  shares,
  SplitError,
  type Expense,
  type RoundRecord,
} from "./index";

const eur = (id: string, payerId: string, amount: number, split: Expense["split"]): Expense => ({ id, payerId, amount, currency: "EUR", split });

describe("splits (N-19)", () => {
  it("spreads cents so equal shares always add up", () => {
    const result = shares(eur("e", "a", 1000, { kind: "equal", members: ["a", "b", "c"] }));
    expect(Object.values(result).reduce((s, v) => s + v, 0)).toBe(1000);
    expect(Object.values(result).sort()).toEqual([333, 333, 334]);
  });
  it("splits by shares and by percentages", () => {
    expect(shares(eur("e", "a", 900, { kind: "shares", shares: { a: 2, b: 1 } }))).toEqual({ a: 600, b: 300 });
    expect(shares(eur("e", "a", 1000, { kind: "percent", percent: { a: 25, b: 75 } }))).toEqual({ a: 250, b: 750 });
  });
  it("refuses amounts that do not add up and percentages that are not 100", () => {
    expect(() => shares(eur("e", "a", 1000, { kind: "amounts", amounts: { a: 400, b: 500 } }))).toThrow(SplitError);
    expect(() => shares(eur("e", "a", 1000, { kind: "percent", percent: { a: 50, b: 40 } }))).toThrow(SplitError);
  });
});

describe("balances and settlement (O-70)", () => {
  it("settles a night out with the fewest transfers", () => {
    const expenses = [
      eur("1", "jade", 6000, { kind: "equal", members: ["jade", "malik", "ines"] }),
      eur("2", "malik", 3000, { kind: "equal", members: ["jade", "malik", "ines"] }),
    ];
    const balance = balances(expenses, [], "EUR");
    expect(balance).toEqual({ jade: 3000, malik: 0, ines: -3000 });
    expect(settle(balance, "EUR")).toEqual([{ fromId: "ines", toId: "jade", amount: 3000 }]);
  });
  it("counts repayments already made", () => {
    const expenses = [eur("1", "jade", 2000, { kind: "equal", members: ["jade", "malik"] })];
    const balance = balances(expenses, [{ fromId: "malik", toId: "jade", amount: 1000, currency: "EUR" }], "EUR");
    expect(settle(balance, "EUR")).toEqual([]);
  });
  it("needs at most n - 1 transfers", () => {
    const people = ["a", "b", "c", "d", "e"];
    const expenses = people.map((p, i) => eur(String(i), p, (i + 1) * 1337, { kind: "equal", members: people }));
    const transfers = settle(balances(expenses, [], "EUR"), "EUR");
    expect(transfers.length).toBeLessThanOrEqual(people.length - 1);
    const after = balances(expenses, transfers.map((t) => ({ ...t, currency: "EUR" })), "EUR");
    expect(Object.values(after).every((v) => v === 0)).toBe(true);
  });
  it("keeps currencies apart on trips", () => {
    const expenses = [eur("1", "a", 1000, { kind: "equal", members: ["a", "b"] }), { ...eur("2", "b", 1000, { kind: "equal", members: ["a", "b"] }), currency: "GBP" }];
    expect(balances(expenses, [], "EUR")).toEqual({ a: 500, b: -500 });
  });
});

describe("a few cents are nobody's debt (O-70)", () => {
  const roundsOf = (people: string[], amount: number, times = 1): Expense[] =>
    Array.from({ length: times }, (_, t) => people.map((p) => eur(`${t}-${p}`, p, amount, { kind: "equal", members: people, turns: true }))).flat();

  it("asks for nothing when everyone paid the same", () => {
    expect(settle(balances(roundsOf(["ana", "bob", "cleo"], 2000), [], "EUR"), "EUR")).toEqual([]);
    expect(settle(balances(roundsOf(["a", "b", "c", "d", "e", "f", "g"], 5000), [], "EUR"), "EUR")).toEqual([]);
  });

  it("still lists 11 cents, and keeps the cents it hides in the balance", () => {
    expect(settle({ ana: -11, bob: 11 }, "EUR")).toEqual([{ fromId: "ana", toId: "bob", amount: 11 }]);
    expect(settle({ ana: -10, bob: 10 }, "EUR")).toEqual([]);
    // Two forgotten 6 cents make a debt of 12: the first one was hidden, never dropped.
    const six = eur("1", "bob", 6, { kind: "equal", members: ["ana"] });
    const balance = balances([six, { ...six, id: "2" }], [], "EUR");
    expect(settle(balance, "EUR")).toEqual([{ fromId: "ana", toId: "bob", amount: 12 }]);
  });

  it("counts the small change in the currency's own smallest coin", () => {
    // Amounts are hundredths in every currency: 10 yen is 1000, and 11 yen is a debt.
    expect(isSettled(1000, "JPY")).toBe(true);
    expect(isSettled(-1100, "JPY")).toBe(false);
    expect(settle({ ana: -1000, bob: 1000 }, "JPY")).toEqual([]);
    expect(isSettled(10, "EUR")).toBe(true);
    expect(isSettled(-11, "EUR")).toBe(false);
    // Three decimals: what is stored is still hundredths, so that is what gets rounded.
    expect(isSettled(10, "KWD")).toBe(true);
    expect(isSettled(11, "KWD")).toBe(false);
  });

  it("says what someone is asked for, the same as the transfers listed", () => {
    const transfers = settle({ ana: -1005, bob: 995, cleo: 10 }, "EUR");
    expect(transfers).toEqual([{ fromId: "ana", toId: "bob", amount: 995 }]);
    expect(amountDue(transfers, "ana")).toBe(-995);
    expect(amountDue(transfers, "bob")).toBe(995);
    expect(amountDue(transfers, "cleo")).toBe(0);
  });

  it("takes turns for the leftover cents, so a season of rounds does not add up to a debt", () => {
    const people = ["ana", "bob", "cleo"];
    expect(settle(balances(roundsOf(people, 2000, 20), [], "EUR"), "EUR")).toEqual([]);
    const pounds = inPoolCurrency({ ...eur("e", "a", 1000, { kind: "amounts", amounts: { a: 500, b: 500 }, turns: true }), currency: "GBP" }, "EUR", 1171);
    expect(pounds.split.turns).toBe(true);
  });

  it("never moves the shares of an expense recorded before that, which may be repaid already", () => {
    for (const id of ["e1", "e2", "e3", "e4"]) expect(shares(eur(id, "a", 2000, { kind: "equal", members: ["a", "b", "c"] }))).toEqual({ a: 667, b: 667, c: 666 });
  });
});

describe("round rotation (N-18)", () => {
  const round = (payerId: string, memberIds: string[], at: number, partyId = "tonight"): RoundRecord => ({ payerId, memberIds, at, partyId });

  it("gives everyone one turn when nobody has paid yet, in a stable order", () => {
    const { order, standings } = roundRotation(["malik", "jade", "ines"], [], "tonight");
    expect(order).toEqual(["ines", "jade", "malik"]);
    expect(standings.every((s) => s.balance === 0 && s.nightsSincePaid === null)).toBe(true);
  });

  it("sends whoever received the most drinks without paying first", () => {
    const history = [round("jade", ["jade", "malik", "ines"], 1), round("malik", ["jade", "malik", "ines"], 2)];
    // Jade +2 -1, Malik +2 -1, Inès -2: Inès pays.
    expect(roundRotation(["jade", "malik", "ines"], history, "tonight").order[0]).toBe("ines");
    // Without Inès, Jade and Malik are even; Jade paid longer ago.
    expect(roundRotation(["jade", "malik"], history, "tonight").order[0]).toBe("jade");
  });

  it("counts drinks given, so a big round pushes its payer back several turns", () => {
    const five = ["a", "b", "c", "d", "e"];
    const { order, standings } = roundRotation(five, [round("a", five, 1)], "tonight");
    expect(standings.find((s) => s.userId === "a")!.balance).toBe(4);
    // Everyone else pays once, then the books are even and A comes back.
    expect(order).toEqual(["b", "c", "d", "e", "a"]);
  });

  it("lets someone far behind tonight pay twice in a row, never for another night", () => {
    const history = (night: string) => [round("jade", ["jade", "malik"], 1, night), round("jade", ["jade", "malik"], 2, night)];
    expect(roundRotation(["jade", "malik"], history("tonight"), "tonight").order).toEqual(["malik", "malik"]);
    expect(roundRotation(["jade", "malik"], history("last-week"), "tonight").order).toEqual(["malik", "jade"]);
  });

  it("counts tonight first: the past costs one turn at most", () => {
    const four = ["ana", "bob", "cleo", "dan"];
    // Twelve nights of four rounds; Dan skipped every other turn, the others covered.
    const history: RoundRecord[] = [];
    for (let night = 0; night < 12; night++) for (const [i, p] of ["ana", "bob", "cleo", night % 2 ? "dan" : "ana"].entries()) history.push(round(p, four, night * 10 + i, `night-${night}`));
    expect(roundRotation(four, history, "tonight").order[0]).toBe("dan");
    const named: string[] = [];
    for (let turn = 0; turn < 4; turn++) {
      const next = roundRotation(four, history, "tonight").order[0]!;
      named.push(next);
      history.push(round(next, four, 1_000 + turn));
    }
    expect([...named].sort()).toEqual(four);
  });

  it("asks someone 30 drinks behind once, then everyone else before them again", () => {
    const history = Array.from({ length: 10 }, (_, night) => [0, 1, 2].map((i) => round(i === 1 ? "bob" : "cleo", ["ana", "bob", "cleo"], night * 10 + i, `night-${night}`))).flat();
    const { order, standings } = roundRotation(["ana", "bob", "cleo"], history, "tonight");
    expect(order[0]).toBe("ana");
    expect([...order].sort()).toEqual(["ana", "bob", "cleo"]);
    // One round behind is the most a past can weigh.
    expect(standings[0]!.balance).toBe(-2);
  });

  it("forgets what is older than the crew's last five nights", () => {
    const night = (n: number, payer: string) => round(payer, ["ana", "bob"], n, `night-${n}`);
    const old = [night(1, "ana"), night(2, "ana")];
    const recent = [3, 4, 5, 6, 7].map((n) => round("theo", ["theo"], n, `night-${n}`));
    expect(roundRotation(["ana", "bob"], [...old, ...recent], "tonight").standings.map((s) => s.balance)).toEqual([0, 0]);
    expect(roundRotation(["ana", "bob"], [...old, ...recent.slice(1)], "tonight").standings.map((s) => s.balance)).toEqual([1, -1]);
  });

  it("breaks tonight's tie with the past, whoever was paid for the most first", () => {
    const history = [round("bob", ["ana", "bob", "cleo"], 1, "last-week"), round("bob", ["ana", "cleo"], 2, "last-week"), round("ana", ["ana", "bob", "cleo"], 3, "last-week")];
    expect(roundRotation(["ana", "bob", "cleo"], history, "tonight").order).toEqual(["cleo", "ana", "bob"]);
  });

  it("credits every member when the payer did not drink", () => {
    const { standings } = roundRotation(["jade", "malik", "ines"], [round("jade", ["malik", "ines"], 1)], "tonight");
    expect(standings.map((s) => s.balance)).toEqual([2, -1, -1]);
  });

  it("counts the drinks received from people who are not here tonight", () => {
    const history = [round("theo", ["theo", "jade"], 1, "last-week")];
    const { order, standings } = roundRotation(["jade", "malik"], history, "tonight");
    expect(order).toEqual(["jade", "malik"]);
    expect(standings[0]!.balance).toBe(-1);
  });

  it("counts nights since someone last paid over the crew's nights with rounds", () => {
    const history = [
      round("ines", ["ines", "jade"], 1, "night-1"),
      round("jade", ["ines", "jade"], 2, "night-2"),
      round("ines", ["ines", "jade"], 3, "night-3"),
      round("malik", ["malik", "jade"], 4, "tonight"),
    ];
    const standings = roundRotation(["jade", "ines", "malik", "lea"], history, "tonight").standings;
    expect(standings.map((s) => s.nightsSincePaid)).toEqual([2, 1, 0, null]);
  });

  it("counts tonight as the next night when no round was logged yet", () => {
    const standings = roundRotation(["jade"], [round("jade", ["jade", "malik"], 1, "last-week")], "tonight").standings;
    expect(standings[0]!.nightsSincePaid).toBe(1);
  });

  it("breaks a tie by who paid longest ago, never paid first", () => {
    const history = [round("jade", ["jade", "ines"], 1), round("ines", ["jade", "ines"], 2)];
    expect(roundRotation(["ines", "jade", "lea"], history, "tonight").order).toEqual(["lea", "jade", "ines"]);
  });

  it("ignores duplicate ids and has no one to name when nobody is there", () => {
    expect(roundRotation(["jade", "jade"], [round("jade", ["jade", "jade", "malik"], 1)], "tonight").standings).toEqual([{ userId: "jade", balance: 1, nightsSincePaid: 0 }]);
    expect(roundRotation([], [], "tonight")).toEqual({ order: [], standings: [] });
  });
});

describe("amounts in the user's locale (QOL-08)", () => {
  it("parses a decimal comma or point", () => {
    expect(parseAmount("12,5")).toBe(1250);
    expect(parseAmount("1 234.56")).toBe(123456);
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("1.234")).toBeNull();
  });
  it("formats large amounts with grouping", () => {
    expect(formatMoney(123456789, "EUR", "fr-FR").replace(/[  ]/g, " ")).toBe("1 234 567,89 €");
    expect(formatMoney(1250, "GBP", "en-GB")).toBe("£12.50");
  });
});

describe("expenses in another currency (N-19)", () => {
  it("reads a typed rate with a comma or a point, and refuses zero or junk", () => {
    expect(parseRate("0,0061")).toBe("0.0061");
    expect(parseRate(" 163.50 ")).toBe("163.5");
    expect(parseRate("007")).toBe("7");
    expect(parseRate("0")).toBeNull();
    expect(parseRate("0.000")).toBeNull();
    expect(parseRate("-2")).toBeNull();
    expect(parseRate("1e3")).toBeNull();
  });
  it("converts in integers, rounding half up to the cent", () => {
    // 12 000 yen at 0.0061: 73.20 euros.
    expect(convertAmount(1_200_000, "0.0061")).toBe(7320);
    expect(convertAmount(1001, "0.5")).toBe(501);
    // A large amount at a rate with nine decimals stays exact.
    expect(convertAmount(100_000_000, "17345.123456789")).toBe(1_734_512_345_679);
    expect(() => convertAmount(100, "0")).toThrow(SplitError);
  });
  it("turns a split by amounts into weights once converted, so shares still add up", () => {
    const expense: Expense = { id: "e", payerId: "a", amount: 1000, currency: "GBP", split: { kind: "amounts", amounts: { a: 300, b: 700 } } };
    const converted = inPoolCurrency(expense, "EUR", 1171);
    expect(converted.currency).toBe("EUR");
    const owed = shares(converted);
    expect(owed.a! + owed.b!).toBe(1171);
    expect(balances([converted], [], "EUR")).toEqual({ a: 820, b: -820 });
    // Same currency or no conversion: untouched.
    expect(inPoolCurrency(expense, "GBP", null)).toBe(expense);
  });
});
