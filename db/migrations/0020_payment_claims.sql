-- Keep the original checkout separate from a card token, which changes on
-- every press of Pay. Older orders have neither a hash nor a recorded mode.
alter table orders
  add column checkout_hash text,
  add column charge_mode text,
  -- A checkout, refund or cleanup worker holds this claim while calling Square.
  -- Millisecond precision lets the server compare the value it read back.
  add column payment_claim_until timestamptz(3),
  -- If the refund response is lost, only an identical refund may be retried.
  add column pending_refund_cents integer,
  add column pending_refund_cancel boolean;
