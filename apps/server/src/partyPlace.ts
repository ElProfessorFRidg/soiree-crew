import type { z } from "zod";
import { HttpError, type Context } from "./context";
import type { partyPlaceSchema } from "./schemas";

// Where a party is, told by the people there: a venue of the crew, someone's home, or outside.
// The phone may suggest it from its own position; only this answer reaches the server.

export type PartyPlaceInput = z.infer<typeof partyPlaceSchema>;

export interface PlaceColumns {
  place_kind: "venue" | "home" | "outside" | null;
  place_venue_id: string | null;
  place_host_id: string | null;
  place_venue_name: string | null;
  place_host_name: string | null;
}

/** A party with the names its place needs. Use it wherever a party is sent to a phone. */
export const PARTY_WITH_PLACE = `p.*,
  (select v.name from venues v where v.id = p.place_venue_id) as place_venue_name,
  (select h.display_name from users h where h.id = p.place_host_id) as place_host_name`;

export function placeView(row: PlaceColumns) {
  // A deleted venue leaves a place without a name: nothing useful is left to show.
  if (row.place_kind === null || (row.place_kind === "venue" && row.place_venue_id === null)) return null;
  return {
    kind: row.place_kind,
    venueId: row.place_venue_id,
    hostId: row.place_host_id,
    name: row.place_kind === "venue" ? row.place_venue_name : row.place_kind === "home" ? row.place_host_name : null,
  };
}

/** The columns to store, once the venue is known to be the crew's and the host to be at the party. */
export async function checkedPlace(ctx: Context, party: { id: string; crew_id: string }, place: PartyPlaceInput | null | undefined): Promise<[string | null, string | null, string | null]> {
  if (!place) return [null, null, null];
  if (place.kind === "venue") {
    const venue = await ctx.db.query("select 1 from venues where id = $1 and crew_id = $2", [place.venueId, party.crew_id]);
    if (!venue.length) throw new HttpError(404, "not_found");
    return ["venue", place.venueId, null];
  }
  if (place.kind === "outside") return ["outside", null, null];
  if (place.hostId) {
    const host = await ctx.db.query(
      "select 1 from crew_members where crew_id = $1 and user_id = $2 union select 1 from party_members where party_id = $3 and user_id = $2",
      [party.crew_id, place.hostId, party.id],
    );
    if (!host.length) throw new HttpError(404, "not_found");
  }
  return ["home", null, place.hostId ?? null];
}
