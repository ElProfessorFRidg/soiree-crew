import { File } from "expo-file-system";
import { Platform } from "react-native";
import { addExpense, uploadReceipt } from "@/server/moneyData";
import type { VaultItem } from "./vault";

type BigExpense = Extract<VaultItem, { kind: "bigExpense" }>;

/** ADP-06: the expense confirmed the morning after, then its receipt. False when only the receipt did not go through. */
export async function sendBigExpense(item: BigExpense): Promise<boolean> {
  await addExpense(item.poolId, item.id, item.expense);
  if (!item.receipt) return true;
  try {
    await uploadReceipt(item.poolId, item.id, item.receipt.data ?? (await new File(item.receipt.uri).base64()));
  } catch {
    return false;
  }
  dropReceipt(item);
  return true;
}

export function dropReceipt(item: BigExpense): void {
  if (!item.receipt || Platform.OS === "web") return;
  try {
    new File(item.receipt.uri).delete();
  } catch {
    // Already gone.
  }
}
