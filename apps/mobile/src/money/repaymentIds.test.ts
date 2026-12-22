import { describe, expect, it } from "vitest";
import { RepaymentIds, transferKey } from "./repaymentIds";

const ids = () => {
  let n = 0;
  return new RepaymentIds(() => `id-${++n}`);
};
const debt = transferKey("EUR", { fromId: "ana", toId: "bob", amount: 1200 });

describe("marking a transfer as paid", () => {
  it("uses the same id for a second tap or a retry, another one for another transfer", () => {
    const repayments = ids();
    const first = repayments.of(debt);
    expect(repayments.of(debt)).toBe(first);
    expect(repayments.of(transferKey("EUR", { fromId: "cy", toId: "bob", amount: 1200 }))).not.toBe(first);
  });

  it("keeps the id while the transfer is still shown, and takes a new one once it was settled", () => {
    const repayments = ids();
    const first = repayments.of(debt);
    repayments.keep([debt]);
    expect(repayments.of(debt)).toBe(first);
    repayments.keep([]);
    expect(repayments.of(debt)).not.toBe(first);
  });
});
