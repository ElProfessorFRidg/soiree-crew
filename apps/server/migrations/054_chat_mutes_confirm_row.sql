-- MSG-12: a conversation someone muted sends them nothing, on any of their phones.
create table conversation_mutes (
  user_id uuid not null references users(id) on delete cascade,
  conversation_id uuid not null references conversations(id) on delete cascade,
  primary key (user_id, conversation_id)
);
create index conversation_mutes_conversation on conversation_mutes(conversation_id);

-- AC-07: the "drinks to confirm" row of a party is settled every minute while it is open.
create index notifications_confirm_drink on notifications(party_id) where kind = 'confirmDrink';
