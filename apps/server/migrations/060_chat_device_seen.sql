-- MSG-02: when each phone last asked for its chats. A group whose phones were all replaced or left
-- behind can start again instead of keeping newcomers waiting for a phone that no longer exists.
alter table chat_devices add column seen_at bigint;
