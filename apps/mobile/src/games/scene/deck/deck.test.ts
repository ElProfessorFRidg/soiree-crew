import { describe, expect, it } from "vitest";
import { bigDeckReducer, contentFor, createBigDeck, seededRandom, type BigDeckAction, type BigDeckKind, type BigDeckState } from "@crew/games";
import { cardText } from "../../cardText";
import { sceneFrame } from "../frame";
import { textWidth, wrapText } from "../metrics";
import { boardAt, deckLayout, faceText, LINE, MARGIN, RULE_EDGE, RULE_LINE, ruleButton, tear, type Rule } from "./layout";
import { askNames, deckAfter, DRAW, firstStep, lastPaid, TEAR, TOSS, uncharged, type DeckStep } from "./steps";

const PHONES = [[390, 844, 59, 34], [375, 667, 20, 0], [430, 932, 59, 34], [360, 640, 24, 0], [844, 390, 0, 21], [667, 375, 0, 0], [820, 1180, 24, 20], [1180, 820, 24, 20]] as const;
const BROKE = "Craqué ?";
const RULE: Rule = { text: "Toute question posée à Malik passe par Lou, son porte-parole officiel.", button: BROKE };
const cases = PHONES.flatMap(([width, height, top, bottom]) =>
  [false, true].flatMap((drunk) => [false, true].flatMap((ruled) => [2, 4, 6, 12, 16].map((seats) => ({ drunk, ruled, seats, frame: sceneFrame({ width, height, top, bottom, drunk }) })))),
).map((c) => ({ ...c, layout: deckLayout(c.frame, c.drunk, c.ruled ? RULE : null, c.seats) }));

describe("the deck fits every screen", () => {
  it("lays the cards between the header, the rule and the dock", () => {
    for (const { frame, layout, ruled } of cases) {
      const { card, home, thick } = layout;
      expect(card.width).toBeGreaterThan(150);
      expect(home.x - card.width / 2).toBeGreaterThanOrEqual(8);
      expect(home.x + card.width / 2).toBeLessThanOrEqual(frame.width - 8);
      expect(home.y - card.height / 2).toBeGreaterThanOrEqual(frame.head + (ruled && !frame.wide ? layout.strip.height : 0));
      expect(home.y + card.height / 2 + thick).toBeLessThanOrEqual(frame.base);
    }
  });

  it("gives every name a board a thumb can hit, under a card that is still there", () => {
    for (const { frame, layout, seats, drunk } of cases) {
      const { board, width, x } = layout.names;
      const last = boardAt(layout, seats - 1);
      expect(last.y + board.height).toBeLessThanOrEqual(frame.base);
      expect(last.x + board.width).toBeLessThanOrEqual(x + width + 0.5);
      if (seats <= 12) expect(board.height).toBeGreaterThanOrEqual(frame.wide ? 34 : drunk && frame.low ? 38 : 40);
      if (!frame.wide) {
        expect(layout.picking.s).toBeGreaterThan(0.2);
        expect(layout.picking.y + (layout.card.height / 2) * layout.picking.s).toBeLessThan(layout.names.y);
      }
    }
  });

  it("shows the rule in force whole, however long, and leaves the card its room", () => {
    const names = { player: "Maximilienne", other: "Jean-Christophe" };
    for (const language of ["fr", "en"] as const)
      for (const rule of Object.values(contentFor(language).bigDeck.rule).flat())
        for (const { frame, drunk } of cases.filter((c) => c.ruled && c.seats === 6)) {
          const text = cardText(rule as string, names);
          const { strip, home, card } = deckLayout(frame, drunk, { text, button: BROKE }, 6);
          const lines = wrapText(text, "bold", strip.size, strip.width - RULE_EDGE - textWidth(BROKE, "bold", ruleButton(drunk, frame.low)) - 46);
          expect(strip.size).toBeGreaterThanOrEqual(drunk ? 16 : 15);
          expect(lines.length * strip.size * RULE_LINE).toBeLessThanOrEqual(strip.height - 10);
          if (!frame.wide) expect(home.y - card.height / 2).toBeGreaterThanOrEqual(frame.head + strip.height);
          expect(card.height).toBeGreaterThan(frame.wide ? 150 : 170);
        }
  });

  it("keeps every card of the game readable, in both languages", () => {
    const names = { player: "Maximilienne", other: "Jean-Christophe" };
    // The least room there is: a rule in force, on the smaller screens.
    const frames = cases.filter((c) => c.seats === 6 && c.ruled && c.frame.width < 850 && c.frame.width !== 820);
    for (const language of ["fr", "en"] as const) {
      const content = contentFor(language).bigDeck;
      const cards = (["dare", "rule", "vote", "minigame"] as const).flatMap((kind: BigDeckKind) => Object.values(content[kind]).flat().map((text) => ({ kind, text: cardText(text as string, names) })));
      expect(cards.length).toBeGreaterThan(100);
      for (const { layout, frame } of frames)
        for (const { text } of cards) {
          const { width, height } = layout.card;
          const face = faceText(layout, names.player, text, "Mini-jeu");
          const { size, lines, top } = face.text;
          for (const line of lines) expect(textWidth(line, "title", size)).toBeLessThanOrEqual(width - 2 * MARGIN + 0.5);
          expect(top + lines.length * size * LINE).toBeLessThanOrEqual(height - (face.picture ? 0 : face.kind.size * 0.86));
          expect(size).toBeGreaterThanOrEqual(frame.wide ? 14 : 15);
          if (!frame.wide && frame.width >= 375) expect(size).toBeGreaterThanOrEqual(18);
        }
    }
  });

  it("tears a card from its top edge to its bottom edge, inside it", () => {
    const line = tear(300, 450);
    expect(line[0]![1]).toBe(0);
    expect(line.at(-1)![1]).toBe(450);
    for (const [x] of line) expect(Math.abs(x - 150)).toBeLessThan(40);
  });
});

describe("the table keeps the card until it has been paid", () => {
  const seats = Array.from({ length: 3 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, noAlcohol: false }));
  const content = contentFor("fr").bigDeck;
  const only = (kind: BigDeckKind, size = 3): BigDeckState => {
    const state = createBigDeck({ players: seats, level: "normal", content, rng: seededRandom(2) });
    return { ...state, deck: Array.from({ length: size }, (_, i) => ({ id: `${kind}${i}`, kind, level: "normal" as const, text: "Un texte." })), deckSize: size };
  };
  const play = (step: DeckStep, action: BigDeckAction, atOnce = false) => deckAfter(step, bigDeckReducer(step.state, action, seededRandom(3)), () => atOnce);

  it("tears a refused dare and stays with whoever refused, while the engine is already with the next one", () => {
    const card = play(firstStep(only("dare")), { type: "draw" });
    expect(card).toMatchObject({ view: "card", dock: DRAW.dock });
    const paid = play(card, { type: "refuse" });
    expect(paid).toMatchObject({ view: "pay", dock: TEAR.dock, paid: { card: { playerId: "p0" }, lines: [{ playerId: "p0", sips: 2 }] } });
    expect(paid.state.order.turn).toBe(1);
    const next = play(paid, { type: "draw" });
    expect(next).toMatchObject({ view: "card", paid: null, gone: { way: "torn", card: { playerId: "p0" } } });
    expect(next.state.current?.playerId).toBe("p1");
  });

  it("throws a dare that was done, and pins a rule", () => {
    expect(play(play(firstStep(only("dare")), { type: "draw" }), { type: "done" })).toMatchObject({ view: "draw", dock: TOSS.dock, gone: { way: "thrown" } });
    expect(play(play(firstStep(only("rule")), { type: "draw" }), { type: "done" })).toMatchObject({ view: "draw", gone: { way: "noted" } });
  });

  it("asks for the names in one step or two", () => {
    expect(play(firstStep(only("vote")), { type: "draw" }, true).view).toBe("names");
    const read = play(firstStep(only("vote")), { type: "draw" });
    expect(read.view).toBe("card");
    expect(askNames(read).view).toBe("names");
    const paid = play(askNames(read), { type: "designate", playerIds: ["p1", "p2"] });
    expect(paid.paid?.lines).toHaveLength(2);
    expect(askNames(paid).view).toBe("pay");
  });

  it("charges a broken rule over whatever is on the table, and gives it back", () => {
    let step = play(play(firstStep(only("rule")), { type: "draw" }), { type: "done" });
    step = play(step, { type: "ruleBroken", playerId: "p2" });
    expect(step).toMatchObject({ view: "draw", charge: [{ playerId: "p2", sips: 1 }] });
    step = play(uncharged(step), { type: "draw" });
    expect(step).toMatchObject({ view: "card", charge: null });
    expect(uncharged(play(step, { type: "ruleBroken", playerId: "p0" }))).toMatchObject({ view: "card", charge: null });
  });

  it("tells who takes on the last card before the game ends, unless it was stopped", () => {
    const last = play(play(firstStep(only("dare", 1)), { type: "draw" }), { type: "refuse" });
    expect(last.state.phase).toBe("end");
    expect(last.view).toBe("pay");
    expect(lastPaid(last).view).toBe("end");
    expect(play(play(firstStep(only("dare", 1)), { type: "draw" }), { type: "done" }).view).toBe("end");
    expect(play(play(firstStep(only("dare")), { type: "draw" }), { type: "stop" }).view).toBe("end");
  });

  it("drops the card of somebody who leaves, and goes on when a player comes back", () => {
    const card = play(firstStep(only("dare")), { type: "draw" });
    expect(play(card, { type: "removePlayer", playerId: "p0" })).toMatchObject({ view: "draw", paid: null, gone: { way: "thrown" } });
    const few = play(play(card, { type: "removePlayer", playerId: "p1" }), { type: "removePlayer", playerId: "p2" });
    expect(few.view).toBe("end");
    expect(play(few, { type: "addPlayer", player: { id: "p7", name: "P7", noAlcohol: false } }).view).toBe("draw");
  });
});
