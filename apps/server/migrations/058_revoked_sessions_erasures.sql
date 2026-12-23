-- SEC-07: sessions ended from elsewhere (another phone, a new password). The phone that still holds the
-- token is told so for 90 days, instead of taking it for an expired session. Only the token's hash, no owner.
create table revoked_sessions (
  token_hash text primary key,
  revoked_at bigint not null
);
create index revoked_sessions_at on revoked_sessions(revoked_at);

-- SEC-08: when the health consent was last withdrawn. A phone that was away compares it with its own
-- copy, and nothing older than it is taken back.
alter table users add column health_withdrawn_at bigint;

-- SYNC-05: the phone a deletion came from (its install id, or its session's hash without an envelope).
-- Only that phone's undo brings the entry back. Null for an erasure, which nothing undoes.
alter table drinks add column deleted_by text;
alter table water add column deleted_by text;
alter table custom_drinks add column deleted_by text;
