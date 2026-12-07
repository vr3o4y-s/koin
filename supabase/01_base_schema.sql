-- 01: Base schema. Run this FIRST, and only on a new, empty Supabase project.
--
-- Every table, function, trigger, index, row-level security policy and grant in the public
-- schema, as a schema-only dump of the live database (no user data). It fails on a database
-- that already has these tables. Files 02 onwards are the changes made over time: on a new
-- project they re-apply what this file already has, and add what a public-schema dump can't
-- hold (storage buckets and their policies, the daily subscription job, auth triggers).
--
-- Regenerate after changing the database:
--   npx supabase db dump --db-url "<session pooler connection string>" -f supabase/01_base_schema.sql
-- then add the header and the sign-up trigger at the end back.

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE EXTENSION IF NOT EXISTS "pg_cron" WITH SCHEMA "pg_catalog";






COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE OR REPLACE FUNCTION "public"."add_group_member_by_email"("gid" "uuid", "member_email" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  uid uuid;
begin
  if not exists (select 1 from public.groups g where g.id = gid and g.created_by = auth.uid()) then
    raise exception 'Only the group creator can add members' using errcode = '42501';
  end if;

  select u.id into uid from auth.users u where lower(u.email) = lower(trim(member_email));
  if uid is null then
    raise exception 'No Money App account uses that email. Ask them to sign up first.' using errcode = 'P0002';
  end if;

  insert into public.group_members (group_id, user_id) values (gid, uid)
  on conflict do nothing;
  return uid;
end;
$$;


ALTER FUNCTION "public"."add_group_member_by_email"("gid" "uuid", "member_email" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."advance_billing_date"("d" "date", "cycle" "text", "bday" integer) RETURNS "date"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  with target as (
    select date_trunc('month', d + case when cycle = 'yearly' then interval '1 year' else interval '1 month' end)::date as m
  )
  select (m + (least(bday, extract(day from (m + interval '1 month - 1 day'))::int) - 1))::date
  from target;
$$;


ALTER FUNCTION "public"."advance_billing_date"("d" "date", "cycle" "text", "bday" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."block_anonymous_users"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if new.is_anonymous then
    raise exception 'Guest accounts are not allowed. Create an account with an email.' using errcode = '42501';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."block_anonymous_users"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."block_guest_writes"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if public.is_guest() then
    raise exception 'Guest accounts can''t save data. Log in or create an account.' using errcode = '42501';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."block_guest_writes"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."block_if_group_completed"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  gid uuid;
begin
  if tg_table_name = 'split_shares' then
    select s.group_id into gid from public.splits s where s.id = new.split_id;
  elsif tg_op = 'DELETE' then
    gid := old.group_id;
  else
    gid := new.group_id;
  end if;

  if exists (select 1 from public.groups g where g.id = gid and g.completed_at is not null) then
    raise exception 'This group is marked as done. Ask the creator to reopen it first.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;


ALTER FUNCTION "public"."block_if_group_completed"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."can_edit_group"("gid" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (select 1 from public.groups g where g.id = gid and g.created_by = auth.uid())
      or exists (
        select 1 from public.group_members m
        where m.group_id = gid and m.user_id = auth.uid() and m.role = 'editor'
      );
$$;


ALTER FUNCTION "public"."can_edit_group"("gid" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_group"("gid" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if not exists (select 1 from public.groups g where g.id = gid and g.created_by = auth.uid()) then
    raise exception 'Only the group creator can delete this group' using errcode = '42501';
  end if;

  -- A done group blocks deleting expenses (15); lift that first, all in this one transaction
  update public.groups set completed_at = null where id = gid;

  delete from public.transactions
    where split_id in (select s.id from public.splits s where s.group_id = gid);
  delete from public.split_shares
    where split_id in (select s.id from public.splits s where s.group_id = gid);
  delete from public.splits where group_id = gid;
  delete from public.group_invites where group_id = gid;
  delete from public.group_members where group_id = gid;
  delete from public.groups where id = gid;
end;
$$;


ALTER FUNCTION "public"."delete_group"("gid" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_split"("sid" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if not exists (
    select 1 from public.splits s
    where s.id = sid
      and (
        s.paid_by = auth.uid()
        or (s.is_settlement and (
              s.recorded_by = auth.uid()
              or exists (select 1 from public.split_shares sh where sh.split_id = s.id and sh.user_id = auth.uid())
            ))
      )
  ) then
    raise exception 'Only the people in this payment can undo it' using errcode = '42501';
  end if;
  delete from public.transactions where split_id = sid;
  delete from public.split_shares where split_id = sid;
  delete from public.splits where id = sid;
end;
$$;


ALTER FUNCTION "public"."delete_split"("sid" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_group_invite"("gid" "uuid", "invite_role" "text" DEFAULT 'editor'::"text", "reset" boolean DEFAULT false) RETURNS TABLE("token" "text", "expires_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if invite_role not in ('editor', 'viewer') then
    raise exception 'Unknown access level' using errcode = '22023';
  end if;
  if not exists (select 1 from public.groups g where g.id = gid and g.created_by = auth.uid()) then
    raise exception 'Only the group creator can share an invite link' using errcode = '42501';
  end if;

  if reset then
    update public.group_invites i set revoked = true
    where i.group_id = gid and i.role = invite_role and not i.revoked;
  end if;

  return query
    select i.token, i.expires_at from public.group_invites i
    where i.group_id = gid and i.role = invite_role and not i.revoked and i.expires_at > now()
    order by i.expires_at desc
    limit 1;
  if found then
    return;
  end if;

  return query
    insert into public.group_invites (group_id, created_by, role) values (gid, auth.uid(), invite_role)
    returning group_invites.token, group_invites.expires_at;
end;
$$;


ALTER FUNCTION "public"."get_group_invite"("gid" "uuid", "invite_role" "text", "reset" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."handle_new_profile_categories"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  perform public.seed_default_categories(new.id);
  return new;
end;
$$;


ALTER FUNCTION "public"."handle_new_profile_categories"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  insert into public.profiles (id, name)
  values (new.id, new.raw_user_meta_data ->> 'name');
  return new;
end;
$$;


ALTER FUNCTION "public"."handle_new_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."handle_split_share_transaction"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  sp record;
  rate numeric;
begin
  select * into sp from public.splits where id = new.split_id;
  if sp is null or sp.is_settlement or new.share_amount <= 0 then
    return new;
  end if;

  select coalesce(p.khr_per_usd, 4000) into rate from public.profiles p where p.id = new.user_id;
  rate := coalesce(rate, 4000);

  insert into public.transactions (user_id, amount, currency, amount_usd, note, date, source, split_id)
  values (
    new.user_id,
    new.share_amount,
    sp.currency,
    case when sp.currency = 'USD' then round(new.share_amount, 2) else round(new.share_amount / rate, 2) end,
    sp.description,
    sp.date,
    'split',
    sp.id
  );
  return new;
end;
$$;


ALTER FUNCTION "public"."handle_split_share_transaction"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."invite_group_view"("tok" "text") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'group_name', g.name,
    'inviter_name', coalesce(p.name, 'Someone'),
    'role', i.role,
    'is_member', exists (
      select 1 from public.group_members m where m.group_id = g.id and m.user_id = auth.uid()
    ),
    'group_id', case
      when exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = auth.uid())
      then g.id
    end,
    'created_by', g.created_by,
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', m.user_id,
               'name', mp.name,
               'emoji', mp.avatar_emoji
             ) order by (m.user_id = g.created_by) desc, m.user_id)
      from public.group_members m
      left join public.profiles mp on mp.id = m.user_id
      where m.group_id = g.id
    ), '[]'::jsonb),
    'splits', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id,
               'paid_by', s.paid_by,
               'total_amount', s.total_amount,
               'currency', s.currency,
               'description', s.description,
               'date', s.date,
               'is_settlement', s.is_settlement,
               'shares', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'user_id', sh.user_id,
                          'share_amount', sh.share_amount,
                          'is_settled', sh.is_settled
                        ))
                 from public.split_shares sh
                 where sh.split_id = s.id
               ), '[]'::jsonb)
             ) order by s.date desc)
      from public.splits s
      where s.group_id = g.id
    ), '[]'::jsonb)
  )
  from public.group_invites i
  join public.groups g on g.id = i.group_id
  left join public.profiles p on p.id = g.created_by
  where i.token = tok and not i.revoked and i.expires_at > now() and g.completed_at is null;
$$;


ALTER FUNCTION "public"."invite_group_view"("tok" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."invite_preview"("tok" "text") RETURNS TABLE("group_name" "text", "inviter_name" "text", "member_count" integer, "role" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select g.name,
         coalesce(p.name, 'Someone'),
         (select count(*)::int from public.group_members m where m.group_id = g.id),
         i.role
  from public.group_invites i
  join public.groups g on g.id = i.group_id
  left join public.profiles p on p.id = g.created_by
  where i.token = tok and not i.revoked and i.expires_at > now() and g.completed_at is null;
$$;


ALTER FUNCTION "public"."invite_preview"("tok" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_group_member"("gid" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
    select 1 from public.group_members
    where group_id = gid and user_id = (select auth.uid())
  );
$$;


ALTER FUNCTION "public"."is_group_member"("gid" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_guest"() RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false);
$$;


ALTER FUNCTION "public"."is_guest"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_member_of_group"("gid" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (select 1 from public.group_members m where m.group_id = gid and m.user_id = auth.uid())
      or exists (select 1 from public.groups g where g.id = gid and g.created_by = auth.uid());
$$;


ALTER FUNCTION "public"."is_member_of_group"("gid" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."join_group_with_invite"("tok" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  gid uuid;
  r text;
begin
  if auth.uid() is null then
    raise exception 'Log in or continue as a guest first' using errcode = '42501';
  end if;

  select i.group_id, i.role into gid, r from public.group_invites i
  where i.token = tok and not i.revoked and i.expires_at > now();
  if gid is null then
    raise exception 'This invite link is invalid or has expired. Ask for a new one.' using errcode = 'P0002';
  end if;

  insert into public.group_members (group_id, user_id, role) values (gid, auth.uid(), r)
  on conflict do nothing;
  return gid;
end;
$$;


ALTER FUNCTION "public"."join_group_with_invite"("tok" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."process_due_subscriptions"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  today date := (now() at time zone 'Asia/Phnom_Penh')::date;
  s record;
  due date;
  rate numeric;
  created integer := 0;
  guard integer;
begin
  for s in
    select * from public.subscriptions
    where is_active and next_billing_date <= today
    for update
  loop
    select coalesce(p.khr_per_usd, 4000) into rate from public.profiles p where p.id = s.user_id;
    rate := coalesce(rate, 4000);
    due := s.next_billing_date;
    guard := 0;

    while due <= today and guard < 36 loop
      -- Skip if this charge was already recorded
      if not exists (
        select 1 from public.transactions t
        where t.subscription_id = s.id and t.date = due
      ) then
        insert into public.transactions
          (user_id, amount, currency, amount_usd, category_id, note, date, source, subscription_id)
        values (
          s.user_id,
          s.amount,
          s.currency,
          case when s.currency = 'USD' then round(s.amount, 2) else round(s.amount / rate, 2) end,
          s.category_id,
          s.name,
          due,
          'subscription',
          s.id
        );
        created := created + 1;
      end if;

      due := public.advance_billing_date(
        due, s.billing_cycle, coalesce(s.billing_day, extract(day from s.next_billing_date)::int)
      );
      guard := guard + 1;
    end loop;

    update public.subscriptions set next_billing_date = due where id = s.id;
  end loop;

  return created;
end;
$$;


ALTER FUNCTION "public"."process_due_subscriptions"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_settlement"("gid" "uuid", "payer" "uuid", "payee" "uuid", "amt" numeric, "cur" "text", "on_date" "date", "method" "text" DEFAULT NULL::"text", "proof" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  sid uuid;
begin
  if auth.uid() is null or auth.uid() not in (payer, payee) then
    raise exception 'Only the person paying or the person getting paid can record this' using errcode = '42501';
  end if;
  if payer = payee then
    raise exception 'Pick two different people' using errcode = '22023';
  end if;
  if not exists (select 1 from public.group_members m where m.group_id = gid and m.user_id = payer)
     or not exists (select 1 from public.group_members m where m.group_id = gid and m.user_id = payee) then
    raise exception 'Both people must be in the group' using errcode = '42501';
  end if;
  if amt is null or amt <= 0 or cur not in ('USD', 'KHR') then
    raise exception 'Invalid amount' using errcode = '22023';
  end if;
  if method is not null and method not in ('cash', 'aba', 'wing', 'bank', 'other') then
    raise exception 'Unknown payment method' using errcode = '22023';
  end if;
  -- A proof photo must be one the caller uploaded into this group's folder
  if proof is not null and proof not like gid::text || '/' || auth.uid()::text || '/%' then
    raise exception 'Invalid proof photo' using errcode = '22023';
  end if;

  insert into public.splits (group_id, paid_by, total_amount, currency, description, date, is_settlement, pay_method, proof_path, recorded_by)
  values (gid, payer, amt, cur, 'Settlement', coalesce(on_date, current_date), true, method, proof, auth.uid())
  returning id into sid;

  insert into public.split_shares (split_id, user_id, share_amount, is_settled)
  values (sid, payee, amt, false);
  return sid;
end;
$$;


ALTER FUNCTION "public"."record_settlement"("gid" "uuid", "payer" "uuid", "payee" "uuid", "amt" numeric, "cur" "text", "on_date" "date", "method" "text", "proof" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."seed_default_categories"("uid" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if exists (select 1 from public.categories where user_id = uid) then
    return;
  end if;

  insert into public.categories (user_id, name, icon) values
    (uid, 'Food & Drinks', '🍜'),
    (uid, 'Transport',     '🛺'),
    (uid, 'Shopping',      '🛍️'),
    (uid, 'Bills',         '🧾'),
    (uid, 'Entertainment', '🎬'),
    (uid, 'Health',        '💊'),
    (uid, 'Education',     '📚'),
    (uid, 'Other',         '📦');
end;
$$;


ALTER FUNCTION "public"."seed_default_categories"("uid" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_group_completed"("gid" "uuid", "done" boolean) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if not exists (select 1 from public.groups g where g.id = gid and g.created_by = auth.uid()) then
    raise exception 'Only the group creator can mark it as done' using errcode = '42501';
  end if;
  update public.groups
     set completed_at = case when done then coalesce(completed_at, now()) else null end
   where id = gid;
end;
$$;


ALTER FUNCTION "public"."set_group_completed"("gid" "uuid", "done" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_member_role"("gid" "uuid", "member" "uuid", "new_role" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if new_role not in ('editor', 'viewer') then
    raise exception 'Unknown access level' using errcode = '22023';
  end if;
  if not exists (select 1 from public.groups g where g.id = gid and g.created_by = auth.uid()) then
    raise exception 'Only the group creator can change access' using errcode = '42501';
  end if;
  if member = auth.uid() then
    raise exception 'The creator always has edit access' using errcode = '22023';
  end if;

  update public.group_members set role = new_role where group_id = gid and user_id = member;
end;
$$;


ALTER FUNCTION "public"."set_member_role"("gid" "uuid", "member" "uuid", "new_role" "text") OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."categories" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "name" "text" NOT NULL,
    "icon" "text",
    "monthly_budget_usd" numeric(12,2),
    CONSTRAINT "categories_monthly_budget_check" CHECK ((("monthly_budget_usd" IS NULL) OR (("monthly_budget_usd" > (0)::numeric) AND ("monthly_budget_usd" < (10000000)::numeric))))
);


ALTER TABLE "public"."categories" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."group_invites" (
    "token" "text" DEFAULT ("replace"(("gen_random_uuid"())::"text", '-'::"text", ''::"text") || "replace"(("gen_random_uuid"())::"text", '-'::"text", ''::"text")) NOT NULL,
    "group_id" "uuid" NOT NULL,
    "created_by" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "expires_at" timestamp with time zone DEFAULT ("now"() + '7 days'::interval) NOT NULL,
    "revoked" boolean DEFAULT false NOT NULL,
    "role" "text" DEFAULT 'editor'::"text" NOT NULL,
    CONSTRAINT "group_invites_role_check" CHECK (("role" = ANY (ARRAY['editor'::"text", 'viewer'::"text"])))
);


ALTER TABLE "public"."group_invites" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."group_members" (
    "group_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "role" "text" DEFAULT 'editor'::"text" NOT NULL,
    CONSTRAINT "group_members_role_check" CHECK (("role" = ANY (ARRAY['editor'::"text", 'viewer'::"text"])))
);


ALTER TABLE "public"."group_members" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."groups" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "created_by" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "completed_at" timestamp with time zone
);


ALTER TABLE "public"."groups" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."profiles" (
    "id" "uuid" NOT NULL,
    "name" "text",
    "default_currency" "text" DEFAULT 'USD'::"text" NOT NULL,
    "khr_per_usd" numeric(12,2) DEFAULT 4000 NOT NULL,
    "avatar_emoji" "text",
    CONSTRAINT "profiles_avatar_emoji_check" CHECK ((("avatar_emoji" IS NULL) OR (("char_length"("avatar_emoji") >= 1) AND ("char_length"("avatar_emoji") <= 16)))),
    CONSTRAINT "profiles_default_currency_check" CHECK (("default_currency" = ANY (ARRAY['USD'::"text", 'KHR'::"text"]))),
    CONSTRAINT "profiles_khr_per_usd_check" CHECK (("khr_per_usd" > (0)::numeric))
);


ALTER TABLE "public"."profiles" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."split_shares" (
    "split_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "share_amount" numeric(12,2) NOT NULL,
    "is_settled" boolean DEFAULT false NOT NULL,
    CONSTRAINT "split_shares_share_amount_check" CHECK (("share_amount" >= (0)::numeric))
);


ALTER TABLE "public"."split_shares" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."splits" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "group_id" "uuid" NOT NULL,
    "paid_by" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "total_amount" numeric(12,2) NOT NULL,
    "currency" "text" NOT NULL,
    "description" "text",
    "date" "date" DEFAULT CURRENT_DATE NOT NULL,
    "is_settlement" boolean DEFAULT false NOT NULL,
    "pay_method" "text",
    "proof_path" "text",
    "recorded_by" "uuid",
    CONSTRAINT "splits_currency_check" CHECK (("currency" = ANY (ARRAY['USD'::"text", 'KHR'::"text"]))),
    CONSTRAINT "splits_pay_method_check" CHECK ((("pay_method" IS NULL) OR ("pay_method" = ANY (ARRAY['cash'::"text", 'aba'::"text", 'wing'::"text", 'bank'::"text", 'other'::"text"])))),
    CONSTRAINT "splits_total_amount_check" CHECK (("total_amount" > (0)::numeric))
);


ALTER TABLE "public"."splits" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."subscriptions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "name" "text" NOT NULL,
    "amount" numeric(12,2) NOT NULL,
    "currency" "text" NOT NULL,
    "billing_cycle" "text" NOT NULL,
    "next_billing_date" "date" NOT NULL,
    "remind_days_before" integer DEFAULT 2 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "category_id" "uuid",
    "billing_day" smallint,
    CONSTRAINT "subscriptions_amount_check" CHECK (("amount" >= (0)::numeric)),
    CONSTRAINT "subscriptions_billing_cycle_check" CHECK (("billing_cycle" = ANY (ARRAY['monthly'::"text", 'yearly'::"text"]))),
    CONSTRAINT "subscriptions_billing_day_check" CHECK ((("billing_day" >= 1) AND ("billing_day" <= 31))),
    CONSTRAINT "subscriptions_currency_check" CHECK (("currency" = ANY (ARRAY['USD'::"text", 'KHR'::"text"])))
);


ALTER TABLE "public"."subscriptions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."transactions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "amount" numeric(12,2) NOT NULL,
    "currency" "text" NOT NULL,
    "amount_usd" numeric(12,2) NOT NULL,
    "category_id" "uuid",
    "note" "text",
    "date" "date" DEFAULT CURRENT_DATE NOT NULL,
    "source" "text" DEFAULT 'manual'::"text" NOT NULL,
    "receipt_url" "text",
    "subscription_id" "uuid",
    "split_id" "uuid",
    CONSTRAINT "transactions_amount_check" CHECK (("amount" >= (0)::numeric)),
    CONSTRAINT "transactions_currency_check" CHECK (("currency" = ANY (ARRAY['USD'::"text", 'KHR'::"text"]))),
    CONSTRAINT "transactions_source_check" CHECK (("source" = ANY (ARRAY['manual'::"text", 'receipt'::"text", 'subscription'::"text", 'split'::"text"])))
);


ALTER TABLE "public"."transactions" OWNER TO "postgres";


ALTER TABLE ONLY "public"."categories"
    ADD CONSTRAINT "categories_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."group_invites"
    ADD CONSTRAINT "group_invites_pkey" PRIMARY KEY ("token");



ALTER TABLE ONLY "public"."group_members"
    ADD CONSTRAINT "group_members_pkey" PRIMARY KEY ("group_id", "user_id");



ALTER TABLE ONLY "public"."groups"
    ADD CONSTRAINT "groups_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."split_shares"
    ADD CONSTRAINT "split_shares_pkey" PRIMARY KEY ("split_id", "user_id");



ALTER TABLE ONLY "public"."splits"
    ADD CONSTRAINT "splits_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."subscriptions"
    ADD CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_pkey" PRIMARY KEY ("id");



CREATE INDEX "categories_user_id_idx" ON "public"."categories" USING "btree" ("user_id");



CREATE INDEX "categories_user_idx" ON "public"."categories" USING "btree" ("user_id");



CREATE INDEX "group_invites_group_id_idx" ON "public"."group_invites" USING "btree" ("group_id");



CREATE INDEX "group_invites_group_idx" ON "public"."group_invites" USING "btree" ("group_id");



CREATE INDEX "group_members_group_idx" ON "public"."group_members" USING "btree" ("group_id");



CREATE INDEX "group_members_user_id_idx" ON "public"."group_members" USING "btree" ("user_id");



CREATE INDEX "group_members_user_idx" ON "public"."group_members" USING "btree" ("user_id");



CREATE INDEX "groups_created_by_idx" ON "public"."groups" USING "btree" ("created_by");



CREATE INDEX "split_shares_split_idx" ON "public"."split_shares" USING "btree" ("split_id");



CREATE INDEX "split_shares_user_idx" ON "public"."split_shares" USING "btree" ("user_id");



CREATE INDEX "splits_group_date_idx" ON "public"."splits" USING "btree" ("group_id", "date" DESC);



CREATE INDEX "splits_group_id_idx" ON "public"."splits" USING "btree" ("group_id");



CREATE INDEX "splits_paid_by_idx" ON "public"."splits" USING "btree" ("paid_by");



CREATE INDEX "subscriptions_user_id_idx" ON "public"."subscriptions" USING "btree" ("user_id");



CREATE INDEX "subscriptions_user_idx" ON "public"."subscriptions" USING "btree" ("user_id");



CREATE INDEX "transactions_category_idx" ON "public"."transactions" USING "btree" ("category_id");



CREATE INDEX "transactions_split_idx" ON "public"."transactions" USING "btree" ("split_id");



CREATE INDEX "transactions_user_date_idx" ON "public"."transactions" USING "btree" ("user_id", "date" DESC);



CREATE INDEX "transactions_user_id_idx" ON "public"."transactions" USING "btree" ("user_id");



CREATE OR REPLACE TRIGGER "block_guest_writes" BEFORE INSERT OR UPDATE ON "public"."categories" FOR EACH ROW EXECUTE FUNCTION "public"."block_guest_writes"();



CREATE OR REPLACE TRIGGER "block_guest_writes" BEFORE INSERT OR UPDATE ON "public"."group_invites" FOR EACH ROW EXECUTE FUNCTION "public"."block_guest_writes"();



CREATE OR REPLACE TRIGGER "block_guest_writes" BEFORE INSERT OR UPDATE ON "public"."group_members" FOR EACH ROW EXECUTE FUNCTION "public"."block_guest_writes"();



CREATE OR REPLACE TRIGGER "block_guest_writes" BEFORE INSERT OR UPDATE ON "public"."groups" FOR EACH ROW EXECUTE FUNCTION "public"."block_guest_writes"();



CREATE OR REPLACE TRIGGER "block_guest_writes" BEFORE INSERT OR UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."block_guest_writes"();



CREATE OR REPLACE TRIGGER "block_guest_writes" BEFORE INSERT OR UPDATE ON "public"."split_shares" FOR EACH ROW EXECUTE FUNCTION "public"."block_guest_writes"();



CREATE OR REPLACE TRIGGER "block_guest_writes" BEFORE INSERT OR UPDATE ON "public"."splits" FOR EACH ROW EXECUTE FUNCTION "public"."block_guest_writes"();



CREATE OR REPLACE TRIGGER "block_guest_writes" BEFORE INSERT OR UPDATE ON "public"."subscriptions" FOR EACH ROW EXECUTE FUNCTION "public"."block_guest_writes"();



CREATE OR REPLACE TRIGGER "block_guest_writes" BEFORE INSERT OR UPDATE ON "public"."transactions" FOR EACH ROW EXECUTE FUNCTION "public"."block_guest_writes"();



CREATE OR REPLACE TRIGGER "group_members_block_when_completed" BEFORE INSERT ON "public"."group_members" FOR EACH ROW EXECUTE FUNCTION "public"."block_if_group_completed"();



CREATE OR REPLACE TRIGGER "on_profile_created_seed_categories" AFTER INSERT ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."handle_new_profile_categories"();



CREATE OR REPLACE TRIGGER "on_split_share_created" AFTER INSERT ON "public"."split_shares" FOR EACH ROW EXECUTE FUNCTION "public"."handle_split_share_transaction"();



CREATE OR REPLACE TRIGGER "split_shares_block_when_completed" BEFORE INSERT ON "public"."split_shares" FOR EACH ROW EXECUTE FUNCTION "public"."block_if_group_completed"();



CREATE OR REPLACE TRIGGER "splits_block_when_completed" BEFORE INSERT OR DELETE ON "public"."splits" FOR EACH ROW EXECUTE FUNCTION "public"."block_if_group_completed"();



ALTER TABLE ONLY "public"."categories"
    ADD CONSTRAINT "categories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."group_invites"
    ADD CONSTRAINT "group_invites_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."group_members"
    ADD CONSTRAINT "group_members_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."group_members"
    ADD CONSTRAINT "group_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."groups"
    ADD CONSTRAINT "groups_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."split_shares"
    ADD CONSTRAINT "split_shares_split_id_fkey" FOREIGN KEY ("split_id") REFERENCES "public"."splits"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."split_shares"
    ADD CONSTRAINT "split_shares_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."splits"
    ADD CONSTRAINT "splits_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."splits"
    ADD CONSTRAINT "splits_paid_by_fkey" FOREIGN KEY ("paid_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."splits"
    ADD CONSTRAINT "splits_recorded_by_fkey" FOREIGN KEY ("recorded_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."subscriptions"
    ADD CONSTRAINT "subscriptions_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."subscriptions"
    ADD CONSTRAINT "subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_split_id_fkey" FOREIGN KEY ("split_id") REFERENCES "public"."splits"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "public"."subscriptions"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



CREATE POLICY "Only real accounts can create groups" ON "public"."groups" AS RESTRICTIVE FOR INSERT TO "authenticated" WITH CHECK ((COALESCE((("auth"."jwt"() ->> 'is_anonymous'::"text"))::boolean, false) = false));



CREATE POLICY "Viewers can only record settlements" ON "public"."splits" AS RESTRICTIVE FOR INSERT TO "authenticated" WITH CHECK (("is_settlement" OR "public"."can_edit_group"("group_id")));



ALTER TABLE "public"."categories" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "create groups" ON "public"."groups" FOR INSERT WITH CHECK (("created_by" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "creator adds members" ON "public"."group_members" FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."groups" "g"
  WHERE (("g"."id" = "group_members"."group_id") AND ("g"."created_by" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "creator deletes group" ON "public"."groups" FOR DELETE USING (("created_by" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "creator edits group" ON "public"."groups" FOR UPDATE USING (("created_by" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "creator removes or member leaves" ON "public"."group_members" FOR DELETE USING ((("user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (EXISTS ( SELECT 1
   FROM "public"."groups" "g"
  WHERE (("g"."id" = "group_members"."group_id") AND ("g"."created_by" = ( SELECT "auth"."uid"() AS "uid")))))));



ALTER TABLE "public"."group_invites" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."group_members" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."groups" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "members add splits they paid" ON "public"."splits" FOR INSERT WITH CHECK (("public"."is_group_member"("group_id") AND ("paid_by" = ( SELECT "auth"."uid"() AS "uid"))));



CREATE POLICY "members view groups" ON "public"."groups" FOR SELECT USING ((("created_by" = ( SELECT "auth"."uid"() AS "uid")) OR "public"."is_group_member"("id")));



CREATE POLICY "members view members" ON "public"."group_members" FOR SELECT USING ("public"."is_group_member"("group_id"));



CREATE POLICY "members view shares" ON "public"."split_shares" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."splits" "s"
  WHERE (("s"."id" = "split_shares"."split_id") AND "public"."is_group_member"("s"."group_id")))));



CREATE POLICY "members view splits" ON "public"."splits" FOR SELECT USING ("public"."is_group_member"("group_id"));



CREATE POLICY "own categories" ON "public"."categories" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "own subscriptions" ON "public"."subscriptions" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "own transactions" ON "public"."transactions" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "payer creates shares" ON "public"."split_shares" FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."splits" "s"
  WHERE (("s"."id" = "split_shares"."split_id") AND ("s"."paid_by" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "payer deletes split" ON "public"."splits" FOR DELETE USING (("paid_by" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "payer edits split" ON "public"."splits" FOR UPDATE USING (("paid_by" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "payer or debtor marks settled" ON "public"."split_shares" FOR UPDATE USING ((("user_id" = ( SELECT "auth"."uid"() AS "uid")) OR (EXISTS ( SELECT 1
   FROM "public"."splits" "s"
  WHERE (("s"."id" = "split_shares"."split_id") AND ("s"."paid_by" = ( SELECT "auth"."uid"() AS "uid")))))));



ALTER TABLE "public"."profiles" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."split_shares" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."splits" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."subscriptions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."transactions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "update own profile" ON "public"."profiles" FOR UPDATE USING (("id" = ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK (("id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "view own or group-mate profiles" ON "public"."profiles" FOR SELECT USING ((("id" = ( SELECT "auth"."uid"() AS "uid")) OR (EXISTS ( SELECT 1
   FROM "public"."group_members" "gm"
  WHERE (("gm"."user_id" = "profiles"."id") AND "public"."is_group_member"("gm"."group_id"))))));





ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";






ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."group_members";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."groups";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."split_shares";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."splits";






GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";











































































































































































REVOKE ALL ON FUNCTION "public"."add_group_member_by_email"("gid" "uuid", "member_email" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."add_group_member_by_email"("gid" "uuid", "member_email" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."can_edit_group"("gid" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_edit_group"("gid" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."delete_group"("gid" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_group"("gid" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."delete_split"("sid" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_split"("sid" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."get_group_invite"("gid" "uuid", "invite_role" "text", "reset" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_group_invite"("gid" "uuid", "invite_role" "text", "reset" boolean) TO "authenticated";



REVOKE ALL ON FUNCTION "public"."invite_group_view"("tok" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."invite_group_view"("tok" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."invite_group_view"("tok" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."invite_preview"("tok" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."invite_preview"("tok" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."invite_preview"("tok" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."is_member_of_group"("gid" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_member_of_group"("gid" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."join_group_with_invite"("tok" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."join_group_with_invite"("tok" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."process_due_subscriptions"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "public"."record_settlement"("gid" "uuid", "payer" "uuid", "payee" "uuid", "amt" numeric, "cur" "text", "on_date" "date", "method" "text", "proof" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."record_settlement"("gid" "uuid", "payer" "uuid", "payee" "uuid", "amt" numeric, "cur" "text", "on_date" "date", "method" "text", "proof" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."seed_default_categories"("uid" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "public"."set_group_completed"("gid" "uuid", "done" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_group_completed"("gid" "uuid", "done" boolean) TO "authenticated";



REVOKE ALL ON FUNCTION "public"."set_member_role"("gid" "uuid", "member" "uuid", "new_role" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_member_role"("gid" "uuid", "member" "uuid", "new_role" "text") TO "authenticated";
























GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."categories" TO "anon";
GRANT ALL ON TABLE "public"."categories" TO "authenticated";
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."categories" TO "service_role";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."group_invites" TO "service_role";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."group_members" TO "anon";
GRANT ALL ON TABLE "public"."group_members" TO "authenticated";
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."group_members" TO "service_role";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."groups" TO "anon";
GRANT ALL ON TABLE "public"."groups" TO "authenticated";
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."groups" TO "service_role";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."profiles" TO "anon";
GRANT ALL ON TABLE "public"."profiles" TO "authenticated";
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."profiles" TO "service_role";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."split_shares" TO "anon";
GRANT ALL ON TABLE "public"."split_shares" TO "authenticated";
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."split_shares" TO "service_role";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."splits" TO "anon";
GRANT ALL ON TABLE "public"."splits" TO "authenticated";
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."splits" TO "service_role";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."subscriptions" TO "anon";
GRANT ALL ON TABLE "public"."subscriptions" TO "authenticated";
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."subscriptions" TO "service_role";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."transactions" TO "anon";
GRANT ALL ON TABLE "public"."transactions" TO "authenticated";
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."transactions" TO "service_role";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT SELECT,USAGE ON SEQUENCES TO "authenticated";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLES TO "service_role";


-- Not part of the dump (it lives on auth.users, outside the public schema):
-- every new account gets a profile (which in turn seeds its starter categories).
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
