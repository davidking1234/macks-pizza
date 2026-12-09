-- The database login the website itself uses (not a migration: run once per
-- database, by hand, with a password made for that database).
--
-- The site signs in as `macks_site`, not as `postgres`, so its password can
-- be changed without touching the owner's, and the owner's is never stored
-- in the hosting settings. Tables made by later migrations are covered by
-- the default privileges below.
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
