-- The database login the website itself uses (not a migration: run once per
-- database, by hand, with a password made for that database).
--
-- The site signs in as `macks_site`, not as `postgres`, so its password can
-- be changed without touching the owner's, and the owner's is never stored
-- in the hosting settings.
--
-- `macks_site` also owns everything in the public schema. Each deploy runs
-- scripts/migrate.mjs as this login, and only an owner may alter a table.
-- On a new database, create the login first and let the first deploy make
-- the tables; then they are its own from the start and the "hand over"
-- part at the bottom is not needed.
--
-- On Vercel the address must be Supabase's Shared pooler in Transaction mode:
--   postgresql://macks_site.<project ref>:<password>@<aws-N-region>.pooler.supabase.com:6543/postgres
-- (`supabase link` writes the pooler's server name to supabase/.temp/pooler-url).

create role macks_site with login bypassrls password '<a long random password>';

grant usage on schema public to macks_site;
grant select, insert, update, delete, truncate on all tables in schema public to macks_site;
grant usage, select, update on all sequences in schema public to macks_site;
grant execute on all functions in schema public to macks_site;

alter default privileges for role postgres in schema public grant select, insert, update, delete, truncate on tables to macks_site;
alter default privileges for role postgres in schema public grant usage, select, update on sequences to macks_site;
alter default privileges for role postgres in schema public grant execute on functions to macks_site;

-- So the site can make and change tables when it deploys.
grant create on schema public to macks_site;
grant macks_site to postgres;

-- Hand over what `postgres` made before this login existed (the practice
-- database needed this once). Run the statements this prints:
--   select format('alter table public.%I owner to macks_site;', tablename)
--     from pg_tables where schemaname = 'public';
--   select format('alter function %s owner to macks_site;', oid::regprocedure)
--     from pg_proc where pronamespace = 'public'::regnamespace;
-- Sequences that belong to a column move with their table.
