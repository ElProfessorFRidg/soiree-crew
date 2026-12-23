/** One id per transfer on screen: marked as paid twice, it is recorded once. */
export class RepaymentIds {
  private readonly ids = new Map<string, string>();
  constructor(private readonly newId: () => string) {}

  of(transfer: string): string {
    const id = this.ids.get(transfer) ?? this.newId();
    this.ids.set(transfer, id);
    return id;
  }

  /** The pool was read again: a transfer no longer there is settled, and the next one like it is another. */
  keep(transfers: readonly string[]): void {
    for (const transfer of this.ids.keys()) if (!transfers.includes(transfer)) this.ids.delete(transfer);
  }
}

export const transferKey = (currency: string, t: { fromId: string; toId: string; amount: number }) => `${currency}-${t.fromId}-${t.toId}-${t.amount}`;
