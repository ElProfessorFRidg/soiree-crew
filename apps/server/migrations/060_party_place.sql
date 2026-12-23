-- Where a party is, in words: one of the crew's venues, someone's home, or outside.
-- Never a position: "at Jade's" says nothing about where Jade lives.
alter table parties add column place_kind text check (place_kind in ('venue', 'home', 'outside'));
alter table parties add column place_venue_id uuid references venues(id) on delete set null;
alter table parties add column place_host_id uuid references users(id) on delete set null;
