-- When the card charge for a held order was started. A held order whose
-- charge was started is never thrown away until we know what the card
-- company did, so a customer cannot be charged with no order to show for it.
alter table orders add column charge_started_at timestamptz;
create index orders_pending on orders (created_at) where status = 'pending';
