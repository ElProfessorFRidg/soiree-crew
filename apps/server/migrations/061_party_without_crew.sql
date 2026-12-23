-- A party no longer needs a crew. It still hangs off a crews row, because pots, photos and chat do, but that
-- row is not saved: it holds the host alone and is never listed. Everyone else is a guest of the party, so
-- people met once do not become crew mates. Keeping the group turns the row into a crew, night included.
alter table crews add column saved boolean not null default true;

-- Such a night belongs to the people who were there, and still does once the group is kept: someone who
-- joins the crew later never sees it.
alter table parties add column without_crew boolean not null default false;

-- An invite to one party, not to its crew.
alter table crew_invites add column party_id uuid references parties(id) on delete cascade;
create index crew_invites_party on crew_invites(party_id) where party_id is not null;

-- Guests cheers with the people of their party only.
alter table cheer_bumps add column party_id uuid references parties(id) on delete set null;

-- "Keep this group": each person is asked, nobody is put in a crew by someone else.
create table crew_offers (
  crew_id uuid not null references crews(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  offered_by uuid references users(id) on delete set null,
  at bigint not null,
  primary key (crew_id, user_id)
);
create index crew_offers_user on crew_offers(user_id);
