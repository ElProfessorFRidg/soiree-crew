-- N-41: secret missions. One round at a time per party; each player hunts the next one of a ring.
-- `mission` is a number: the words live in the app, in each phone's language.
create table mission_rounds (
  id uuid primary key,
  party_id uuid not null references parties (id) on delete cascade,
  created_by uuid references users (id) on delete set null,
  created_at bigint not null,
  started_at bigint,
  ended_at bigint,
  winner_id uuid references users (id) on delete set null
);
create unique index mission_rounds_open on mission_rounds (party_id) where ended_at is null;
create index mission_rounds_party on mission_rounds (party_id, created_at);
create table mission_players (
  round_id uuid not null references mission_rounds (id) on delete cascade,
  user_id uuid not null references users (id) on delete cascade,
  joined_at bigint not null,
  target_id uuid,
  mission integer,
  swapped boolean not null default false,
  hits integer not null default 0,
  out_at bigint,
  out_by uuid,
  claim_at bigint,
  primary key (round_id, user_id)
);
create index mission_players_user on mission_players (user_id);
-- N-42: bets of the night. A pick is final; the result needs the losing side's word, or two voices.
create table party_bets (
  id uuid primary key,
  party_id uuid not null references parties (id) on delete cascade,
  created_by uuid references users (id) on delete set null,
  question text not null,
  stake integer not null,
  created_at bigint not null,
  closes_at bigint,
  outcome boolean,
  settled_at bigint
);
create index party_bets_party on party_bets (party_id, created_at);
create table party_bet_picks (
  bet_id uuid not null references party_bets (id) on delete cascade,
  user_id uuid not null references users (id) on delete cascade,
  side boolean not null,
  at bigint not null,
  primary key (bet_id, user_id)
);
create index party_bet_picks_user on party_bet_picks (user_id);
create table party_bet_calls (
  bet_id uuid not null references party_bets (id) on delete cascade,
  user_id uuid not null references users (id) on delete cascade,
  outcome boolean not null,
  at bigint not null,
  primary key (bet_id, user_id)
);
create index party_bet_calls_user on party_bet_calls (user_id);
-- N-43: the plan of the night, stop after stop. `moved_at` is when someone said "we're moving there".
create table party_stops (
  id uuid primary key,
  party_id uuid not null references parties (id) on delete cascade,
  created_by uuid references users (id) on delete set null,
  name text not null,
  at bigint not null,
  created_at bigint not null,
  moved_at bigint,
  moved_by uuid references users (id) on delete set null
);
create index party_stops_party on party_stops (party_id, at);
