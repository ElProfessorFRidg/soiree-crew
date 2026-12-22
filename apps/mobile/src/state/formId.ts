import { useCallback, useState } from "react";
import { newId } from "./store";

/**
 * The id of what a form creates. It stays the same until the server said yes, so a second try after
 * a lost answer is not recorded twice; `renew` starts the next one on a form that stays open.
 */
export function useFormId(): [id: string, renew: () => void] {
  const [id, setId] = useState(newId);
  return [id, useCallback(() => setId(newId()), [])];
}
