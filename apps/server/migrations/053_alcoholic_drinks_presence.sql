-- PROF-02, N-12, N-15: whether a logged drink holds alcohol. Its strength is sealed, and counting drinks
-- needs this in SQL. Null until the server has read the older rows; the kind stands in meanwhile.
alter table drinks add column alcoholic boolean;
create index drinks_alcoholic_missing on drinks(id) where alcoholic is null and sealed <> '';

-- N-14: who gave a sign of life at a party is read from everything tied to it.
create index water_party on water(party_id);
create index check_ins_party on check_ins(party_id);
create index expenses_party on expenses(party_id);

-- TER-04: once a minute the server looks up the check-ins that just started to count.
create index check_ins_at on check_ins(at);
