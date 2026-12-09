-- How many times sending an email has been tried, so a hiccup at the email
-- service is retried a few times and then left for staff to see.
alter table emails add column attempts integer not null default 0;
create index emails_waiting on emails (created_at) where sent_at is null;
