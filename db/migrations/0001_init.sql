-- Mack's Pizza: first schema.
-- Money is in cents and includes sales tax. Times of day are minutes since
-- midnight, restaurant local time (America/New_York).

create table settings (
  id boolean primary key default true check (id),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
insert into settings (id) values (true);

-- The practice site can pretend it is another day and time.
create table practice_clock (
  id boolean primary key default true check (id),
  -- True marks this whole database as the practice site: fake money, a
  -- pretend clock and the simulator. Never true on the live database.
  enabled boolean not null default false,
  -- When set, the pretend time that was showing at real time `set_at`.
  pretend_time timestamptz,
  set_at timestamptz,
  -- False freezes the pretend time until someone moves it.
  running boolean not null default true,
  -- How many pretend minutes pass per real minute.
  speed real not null default 1,
  -- What the simulator is doing (see src/server/simulator.ts).
  sim jsonb
);
insert into practice_clock (id) values (true);

create table staff (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  username text not null unique check (username = lower(username)),
  role text not null check (role in ('employee', 'manager', 'admin')),
  -- The shared login that stays signed in on kitchen devices.
  is_kitchen boolean not null default false,
  password_hash text not null,
  must_change_password boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table customers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  name text not null,
  phone text,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table sessions (
  id uuid primary key default gen_random_uuid(),
  -- SHA-256 of the cookie value, so a database leak does not leak sessions.
  token_hash text not null unique,
  staff_id uuid references staff (id) on delete cascade,
  customer_id uuid references customers (id) on delete cascade,
  -- Practice site only: the role this person is trying out.
  acting_role text,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  check ((staff_id is null) <> (customer_id is null))
);
create index sessions_expires_at on sessions (expires_at);

create table login_attempts (
  id bigint generated always as identity primary key,
  key text not null,
  at timestamptz not null default now()
);
create index login_attempts_key_at on login_attempts (key, at);

create table orders (
  id uuid primary key default gen_random_uuid(),
  -- Short code used in links to the order.
  code text not null unique,
  service_date date not null,
  kind text not null check (kind in ('pickup', 'dineIn', 'walkIn')),
  source text not null check (source in ('online', 'staff')),
  -- The pickup number, or when an in-person order is due on the board.
  time_min integer not null check (time_min between 0 and 1439),
  name text,
  phone text,
  email text,
  table_code text,
  to_go boolean not null default false,
  -- pending: online order holding its time while the card is charged.
  status text not null default 'open' check (status in ('pending', 'open', 'done', 'cancelled')),
  paid boolean not null default false,
  payment_method text check (payment_method in ('card', 'practice', 'register')),
  subtotal_cents integer not null,
  tip_cents integer not null default 0,
  total_cents integer not null,
  -- An amount due typed by staff, which overrides our own total.
  amount_typed_cents integer,
  price_unsure boolean not null default false,
  raw_text text,
  note text,
  customer_id uuid references customers (id) on delete set null,
  square_order_id text,
  square_payment_id text,
  refunded_cents integer not null default 0,
  -- SHA-256 of the token in a guest's "manage my order" link.
  manage_token_hash text,
  created_by uuid references staff (id) on delete set null,
  -- Sent by the checkout page, so a double tap cannot order twice.
  idempotency_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  done_at timestamptz,
  cancelled_at timestamptz
);
create index orders_service_date_time on orders (service_date, time_min);
create index orders_customer on orders (customer_id);

create table order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders (id) on delete cascade,
  position integer not null,
  -- The item as the app understands it (see src/lib/order.ts).
  item jsonb not null,
  -- The item in kitchen shorthand, as shown on the board.
  text text not null,
  -- How many pies this line adds to its five-minute block.
  pies integer not null default 0,
  price_cents integer not null,
  unsure boolean not null default false,
  stage text not null default 'waiting' check (stage in ('waiting', 'in', 'out')),
  in_at timestamptz,
  out_at timestamptz
);
create index order_items_order on order_items (order_id, position);

-- Pickup times staff have removed from online ordering.
create table closed_blocks (
  service_date date not null,
  block_min integer not null,
  primary key (service_date, block_min)
);

-- One row per day. The version goes up whenever anything on that day's board
-- changes, so screens can ask "anything new?" cheaply. Online orders lock the
-- row while they take a pickup time, so two orders cannot take the same one.
create table day_state (
  service_date date primary key,
  version bigint not null default 0
);

create function bump_day(day date) returns void
language sql set search_path = public as $$
  insert into day_state (service_date, version) values (day, 1)
  on conflict (service_date) do update set version = day_state.version + 1;
$$;

create function orders_bump_day() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op <> 'INSERT' then
    perform bump_day(old.service_date);
  end if;
  if tg_op <> 'DELETE' and (tg_op = 'INSERT' or new.service_date <> old.service_date) then
    perform bump_day(new.service_date);
  end if;
  return null;
end;
$$;
create trigger orders_bump_day after insert or update or delete on orders
  for each row execute function orders_bump_day();

create function order_items_bump_day() returns trigger
language plpgsql set search_path = public as $$
declare
  day date;
begin
  select service_date into day from orders
    where id = coalesce(new.order_id, old.order_id);
  if day is not null then
    perform bump_day(day);
  end if;
  return null;
end;
$$;
create trigger order_items_bump_day after insert or update or delete on order_items
  for each row execute function order_items_bump_day();

create function closed_blocks_bump_day() returns trigger
language plpgsql set search_path = public as $$
begin
  perform bump_day(coalesce(new.service_date, old.service_date));
  return null;
end;
$$;
create trigger closed_blocks_bump_day after insert or delete on closed_blocks
  for each row execute function closed_blocks_bump_day();

-- Every email the site sends is kept here. The practice site shows them on
-- screen instead of sending them.
create table emails (
  id uuid primary key default gen_random_uuid(),
  to_email text not null,
  subject text not null,
  body_text text not null,
  order_id uuid references orders (id) on delete set null,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  error text
);
create index emails_created_at on emails (created_at desc);

-- Who did what, for sorting out mistakes after a busy night.
create table activity (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor text not null,
  action text not null,
  order_id uuid,
  detail jsonb
);
create index activity_at on activity (at desc);

-- Supabase serves every table in this schema through its public web API.
-- Row level security with no policies shuts that door: only the app's own
-- server connection, which owns the tables, can read or write.
alter table settings enable row level security;
alter table practice_clock enable row level security;
alter table staff enable row level security;
alter table customers enable row level security;
alter table sessions enable row level security;
alter table login_attempts enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;
alter table closed_blocks enable row level security;
alter table day_state enable row level security;
alter table emails enable row level security;
alter table activity enable row level security;
revoke execute on function bump_day(date) from public;

-- Supabase also gives its public roles rights on everything in this schema.
-- Take them away, now and for anything created later. (A plain Postgres
-- database, as used in development, has no such roles.)
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on all tables in schema public from anon, authenticated;
    revoke all on all functions in schema public from anon, authenticated;
    revoke all on all sequences in schema public from anon, authenticated;
    alter default privileges in schema public revoke all on tables from anon, authenticated;
    alter default privileges in schema public revoke all on functions from anon, authenticated;
    alter default privileges in schema public revoke all on sequences from anon, authenticated;
  end if;
end $$;
