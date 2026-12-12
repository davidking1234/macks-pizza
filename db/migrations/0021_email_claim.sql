-- A worker owns a message briefly. Only a provider acknowledgment sets
-- sent_at. Millisecond precision lets the worker compare the claim it read.
alter table emails
  add column send_claim_until timestamptz(3),
  add column resend_id text,
  add column screen_only boolean not null default false;

-- Practice Night can delete an order and leave its email with no order_id.
-- Older detached practice messages cannot be distinguished from simulations.
update emails e set screen_only = true
where exists (select 1 from orders o where o.id = e.order_id and o.note = 'practice')
  or (e.order_id is null and exists (select 1 from practice_clock where enabled));
