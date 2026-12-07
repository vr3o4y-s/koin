-- 08: Table privileges for the Data API roles.
-- Newer Supabase projects do not auto-grant new tables to the API roles, so
-- requests fail with "permission denied for table ..." (42501) before RLS runs.
-- Grants decide WHICH ROLE may touch a table; RLS policies still decide WHICH ROWS.
-- Only logged-in users (authenticated) get access; logged-out visitors (anon) get none.

grant usage on schema public to authenticated;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Apply the same to tables created later
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public
  grant usage, select on sequences to authenticated;
