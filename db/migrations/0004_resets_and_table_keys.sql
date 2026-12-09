-- Links that let a customer choose a new password. Only the SHA-256 of the
-- link's secret is kept, each link works once, and only for an hour.
create table password_resets (
  token_hash text primary key,
  customer_id uuid not null references customers (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);
create index password_resets_customer on password_resets (customer_id);
alter table password_resets enable row level security;

-- The secret behind the codes printed for the tables. Each table's code
-- carries a short key worked out from this, so an order can only be sent to
-- a table by someone who scanned its code. It sits beside the settings, not
-- inside them, so it is never sent to a browser with them.
alter table settings add column table_secret text;
