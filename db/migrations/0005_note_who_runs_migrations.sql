-- A note in the database itself, for anyone looking at it directly.
comment on table schema_migrations is
  'Filled in by scripts/migrate.mjs, which runs each time the site deploys. Do not edit by hand.';
