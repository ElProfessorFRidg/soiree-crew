-- O-04, PROF-02: until now the app said nobody else sees the profile photo. A photo already here
-- stays that way until its owner says yes.
alter table profile_photos add column shown boolean not null default false;
