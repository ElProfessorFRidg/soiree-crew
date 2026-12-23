-- O-36: where the party is, in the words of whoever plans it ("Le Zinc", "chez Ana"). Read by its members only.
alter table parties add column place text not null default '';
