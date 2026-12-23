import { describe, expect, it } from "vitest";
import { DOCK_WIDTH, sceneFrame } from "../frame";
import { textWidth } from "../metrics";
import { nameEnd, PAD, tip } from "./layout";
import { CODE, entryLayout, lobbyLayout, revealLayout, scoresLayout, SHEET_RATIO, STUB, stubRoom, turnLayout, type Role } from "./room";
import { PINNED } from "./steps";

const SCREENS = [
  ["iPhone 15", 393, 852, 59, 34],
  ["iPhone SE", 375, 667, 20, 0],
  ["small Android", 360, 640, 24, 0],
  ["Pro Max", 440, 956, 62, 34],
  ["tablet", 820, 1180, 24, 20],
  ["tablet, sideways", 1180, 820, 24, 20],
  ["Android, sideways", 844, 390, 0, 21],
] as const;
const ROLES: Role[] = ["draws", "guesses", "found"];
const every = SCREENS.flatMap(([name, width, height, top, bottom]) => [false, true].map((drunk) => ({ name: `${name}${drunk ? ", late" : ""}`, drunk, frame: sceneFrame({ width, height, top, bottom, drunk }) })));
const NAMES = ["Jade", "Maximilienne", "Zoé", "Inès", "Théo", "Lou", "Sam", "Élodie"];

describe.each(every)("a room on $name", ({ frame, drunk }) => {
  it("holds the code, the choices and nothing under the dock before a room", () => {
    const { pad, inside, cell, choice } = entryLayout(frame, drunk);
    expect(pad.x).toBeGreaterThanOrEqual(0);
    expect(pad.x + pad.width).toBeLessThanOrEqual(frame.width);
    expect(pad.y + pad.height).toBeLessThanOrEqual(frame.base);
    expect(inside.y + inside.height).toBeLessThanOrEqual(pad.y + pad.height - PAD.pile);
    expect(CODE * cell + (CODE - 1) * 10).toBeLessThanOrEqual(inside.width + 0.01);
    expect(cell).toBeGreaterThanOrEqual(44);
    expect(choice).toBeGreaterThanOrEqual(44);
  });

  it.each([1, 3, 6, 8])("shows the code and %i pencils over the dock", (count) => {
    const { pad, code, info, pencils } = lobbyLayout(frame, count);
    expect(textWidth("WWWW", "numeral", code)).toBeLessThanOrEqual(pad.width - 40);
    expect(code).toBeGreaterThan(50);
    if (!frame.wide) expect(info.y).toBeGreaterThanOrEqual(pad.y + pad.height);
    expect(pencils.y + count * (pencils.thick + pencils.gap) - pencils.gap).toBeLessThanOrEqual(frame.base);
    expect(pencils.x + pencils.length).toBeLessThanOrEqual(frame.width);
    expect(stubRoom(pencils.length, pencils.thick)).toBeGreaterThan(60);
    expect(pencils.length * STUB).toBeLessThan(pencils.length - 100);
  });

  const boards = ROLES.flatMap((role) => (role === "guesses" ? [0, frame.wide ? 190 : frame.low ? 260 : 336] : [0]).map((keyboard) => ({ role, keyboard })));
  it.each(boards)("$role, with $keyboard px of keyboard", ({ role, keyboard }) => {
    for (const climbs of [true, false]) {
      const l = turnLayout(frame, role, { keyboard, drunk, climbs });
      const { pad, canvas, pencil, count, panel, strip, aside } = l;
      expect(canvas.width / canvas.height).toBeCloseTo(SHEET_RATIO, 5);
      expect(pad.x).toBeGreaterThanOrEqual(0);
      expect(pad.x + pad.width).toBeLessThanOrEqual(aside ? panel.x : frame.width);
      if (!aside) expect(pad.y + pad.height).toBeLessThanOrEqual(panel.y);
      expect(pad.y).toBeGreaterThanOrEqual(l.high ? frame.head : pencil.y + pencil.thick);
      expect(pencil.x + pencil.length + 10).toBeLessThanOrEqual(frame.width - count.right - 2 * textWidth("0", "numeral", count.size) + 1);
      expect(nameEnd("Maximilienne", pencil.thick) + tip(pencil.thick)).toBeLessThan(pencil.length);
      // With everything on the screen the drawing is still the biggest thing on it.
      if (!keyboard && !frame.wide) expect(canvas.width).toBeGreaterThan(frame.width * (aside ? 0.5 : 0.62));
      if (keyboard && !aside) expect(canvas.width).toBeGreaterThan(frame.low ? 130 : 200);
      if (!aside && keyboard) expect(panel.y + l.padding + l.field).toBeLessThanOrEqual(frame.height - keyboard);
      if (strip && !aside) {
        if (role === "draws") expect(strip.y + strip.height).toBeLessThanOrEqual(pad.y);
        else {
          expect(strip.y).toBeGreaterThanOrEqual(pad.y + pad.height);
          expect(strip.y + strip.height).toBeLessThanOrEqual(panel.y + 1);
        }
      }
      if (role === "found") {
        expect(l.band.x).toBeGreaterThanOrEqual(-1);
        expect(l.band.y + l.band.height).toBeLessThanOrEqual(aside ? frame.height : panel.y);
      }
    }
  });

  it.each([0, 1, 2, 5, 8])("hangs the sheet over %i lines of points", (count) => {
    const { canvas } = turnLayout(frame, "guesses", { keyboard: 0, drunk, climbs: true });
    const { sheet, reason, gains } = revealLayout(frame, canvas, count);
    expect(gains).toHaveLength(count);
    if (frame.wide) expect(sheet.x + sheet.width / 2).toBeLessThan(reason.x);
    else expect(sheet.y + sheet.height).toBeLessThanOrEqual(reason.y);
    expect(sheet.width).toBeGreaterThan(120);
    // It hangs crooked: its foot goes to the right.
    if (!frame.wide) expect(sheet.x + sheet.width / 2 + sheet.height * Math.sin((-PINNED * Math.PI) / 180)).toBeLessThanOrEqual(frame.width);
    for (const gain of gains) {
      expect(gain.width).toBeGreaterThan(120);
      expect(gain.x + gain.width).toBeLessThanOrEqual(frame.width);
      expect(gain.y + gain.height).toBeLessThanOrEqual(frame.height - frame.bottom);
      expect(gain.y).toBeGreaterThanOrEqual(reason.y + reason.height);
    }
  });

  it("makes the pencils as long as the scores, whatever the names", () => {
    const people = NAMES.map((name, i) => ({ name, score: [910, 640, 640, 300, 200, 90, 10, 0][i]! }));
    const { title, rows } = scoresLayout(frame, "Égalité en tête, personne ne gagne.", people);
    rows.forEach((row, i) => {
      expect(row.y).toBeGreaterThanOrEqual(frame.wide ? frame.head : title.y + title.height);
      expect(row.y + row.thick).toBeLessThanOrEqual(frame.base);
      expect(row.length + textWidth(String(people[i]!.score), "numeral", row.thick * 0.66)).toBeLessThanOrEqual(frame.wide ? title.x : frame.width);
      expect(row.name).toBeGreaterThanOrEqual(12);
      const before = rows[i - 1];
      if (before) expect(people[i]!.score === people[i - 1]!.score ? row.length === before.length : row.length < before.length).toBe(true);
    });
  });
});

it("keeps what is typed under the thumb of a tablet", () => {
  const frame = sceneFrame({ width: 820, height: 1180, top: 24, bottom: 20, drunk: false });
  expect(turnLayout(frame, "guesses", { keyboard: 400, drunk: false, climbs: true }).panel.width).toBeGreaterThan(DOCK_WIDTH);
});
