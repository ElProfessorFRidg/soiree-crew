-- N-29: the last thing this person did with the app themselves. A round someone else logs for them,
-- a low battery or a moving phone never writes it. last_activity_at stays what makes the night count.
alter table party_members add column last_seen_at bigint;
update party_members set last_seen_at = last_activity_at;
-- N-29: how many times the others were told this person went quiet, in the night that starts at quiet_night.
alter table party_members add column quiet_alerts integer not null default 0;
alter table party_members add column quiet_night bigint;
