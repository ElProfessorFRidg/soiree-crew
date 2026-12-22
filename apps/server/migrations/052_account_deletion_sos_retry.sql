-- O-07: what a deleted account made for its crew (venues, pools, expenses, repayments) stays for the
-- others, without an author. Before this, any such row made the deletion of the account fail.
alter table venues alter column created_by drop not null;
alter table venues drop constraint venues_created_by_fkey;
alter table venues add constraint venues_created_by_fkey foreign key (created_by) references users(id) on delete set null;

alter table pools alter column created_by drop not null;
alter table pools drop constraint pools_created_by_fkey;
alter table pools add constraint pools_created_by_fkey foreign key (created_by) references users(id) on delete set null;

alter table expenses alter column created_by drop not null;
alter table expenses drop constraint expenses_created_by_fkey;
alter table expenses add constraint expenses_created_by_fkey foreign key (created_by) references users(id) on delete set null;

alter table repayments alter column created_by drop not null;
alter table repayments drop constraint repayments_created_by_fkey;
alter table repayments add constraint repayments_created_by_fkey foreign key (created_by) references users(id) on delete set null;

alter table check_ins drop constraint check_ins_overturned_by_fkey;
alter table check_ins add constraint check_ins_overturned_by_fkey foreign key (overturned_by) references users(id) on delete set null;

-- N-28: the id the phone made for one SOS, so a retry on a bad network never alerts twice. One request
-- alerts each of the person's crews, hence the crew in the key.
alter table sos_alerts add column request_id uuid;
create unique index sos_alerts_request on sos_alerts(user_id, request_id, crew_id);
