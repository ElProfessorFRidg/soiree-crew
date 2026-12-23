import { create } from "zustand";

/** PROF-02: the photos of the crew mates and friends who show theirs, by user id. Links live a day or two: never saved. */
export const useFaces = create<{ byId: Record<string, string> }>(() => ({ byId: {} }));

/** What a list from the server says of these people: a photo, or none any more. */
export function rememberFaces(people: readonly { id: string; photoUrl?: string }[]): void {
  const before = useFaces.getState().byId;
  const byId = { ...before };
  for (const { id, photoUrl } of people) {
    if (photoUrl) byId[id] = photoUrl;
    else delete byId[id];
  }
  const ids = Object.keys(byId);
  if (ids.length !== Object.keys(before).length || ids.some((id) => byId[id] !== before[id])) useFaces.setState({ byId });
}

export const forgetFaces = (): void => useFaces.setState({ byId: {} });
