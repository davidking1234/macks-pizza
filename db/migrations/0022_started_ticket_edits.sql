-- Keep the kitchen alert across reloads and on every tablet until handoff.
alter table orders add column changed_after_start boolean not null default false;
