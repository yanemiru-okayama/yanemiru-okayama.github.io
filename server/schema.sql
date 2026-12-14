-- ヤネミル岡山：業者ごとの単価（非公開）と申し込みの保存。Supabase の SQL Editor で実行済み。
-- どの表も RLS を有効にし、ポリシーを作らない＝外からは直接読めない。読み書きは Edge Function「quote」だけが行う。
create table if not exists public.contractors (
  id text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  name text not null,
  tel text,
  notify_email text,
  works jsonb not null default '["wall","roof","flat"]'::jsonb,
  region boolean not null default false,
  show_breakdown boolean not null default false,
  active boolean not null default true,
  owner uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create table if not exists public.contractor_prices (
  contractor_id text primary key references public.contractors(id) on delete cascade,
  prices jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create table if not exists public.leads (
  id bigint generated always as identity primary key,
  contractor_id text not null references public.contractors(id),
  created_at timestamptz not null default now(),
  name text,
  contact text not null,
  address text,
  message text,
  total integer,
  summary jsonb
);
create index if not exists leads_contractor_created on public.leads (contractor_id, created_at desc);
alter table public.contractors enable row level security;
alter table public.contractor_prices enable row level security;
alter table public.leads enable row level security;
revoke all on public.contractors, public.contractor_prices, public.leads from anon, authenticated;
grant all on public.contractors, public.contractor_prices, public.leads to service_role;
grant usage, select on all sequences in schema public to service_role;
insert into public.contractors (id, name, works, show_breakdown) values ('demo', 'サンプル塗装店（デモ）', '["wall","roof","flat"]', false) on conflict (id) do nothing;
insert into public.contractor_prices (contractor_id, prices) values ('demo', '{"wall_si":1900,"wall_fu":2400,"wall_mu":2800,"ashiba":750}') on conflict (contractor_id) do nothing;

-- ===== 業者ログイン用（2026-12-07 追加）=====
alter table public.contractors add column if not exists owner_email text;
create unique index if not exists contractors_owner_email on public.contractors (lower(owner_email));
alter table public.contractor_prices drop constraint if exists prices_shape;
alter table public.contractor_prices add constraint prices_shape check (jsonb_typeof(prices) = 'object' and pg_column_size(prices) < 20000);
alter table public.contractors drop constraint if exists contractors_text_len;
alter table public.contractors add constraint contractors_text_len check (char_length(name) between 1 and 80 and (tel is null or char_length(tel) <= 30) and jsonb_typeof(works) = 'array' and pg_column_size(works) < 200);
-- ログインした業者は、自分の会社の行だけを読み書きできる（メールアドレスで照合）
create or replace function public.my_contractor_ids() returns setof text language sql stable security definer set search_path = '' as $$
  select id from public.contractors where owner_email is not null and lower(owner_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
$$;
revoke all on function public.my_contractor_ids() from public, anon;
grant execute on function public.my_contractor_ids() to authenticated;
grant select on public.contractors, public.contractor_prices, public.leads to authenticated;
grant update (name, tel, works, show_breakdown) on public.contractors to authenticated;
grant update (prices, updated_at) on public.contractor_prices to authenticated;
drop policy if exists own_select on public.contractors;
create policy own_select on public.contractors for select to authenticated using (id in (select public.my_contractor_ids()));
drop policy if exists own_update on public.contractors;
create policy own_update on public.contractors for update to authenticated using (id in (select public.my_contractor_ids())) with check (id in (select public.my_contractor_ids()));
drop policy if exists own_select on public.contractor_prices;
create policy own_select on public.contractor_prices for select to authenticated using (contractor_id in (select public.my_contractor_ids()));
drop policy if exists own_update on public.contractor_prices;
create policy own_update on public.contractor_prices for update to authenticated using (contractor_id in (select public.my_contractor_ids())) with check (contractor_id in (select public.my_contractor_ids()));
drop policy if exists own_select on public.leads;
create policy own_select on public.leads for select to authenticated using (contractor_id in (select public.my_contractor_ids()));

-- ===== パスワード方式のログイン用（2026-12-07 追加）=====
alter table public.contractors add column if not exists reg_code_hash text;
alter table public.contractors add column if not exists reg_fails integer not null default 0;
revoke select on public.contractors from authenticated;
grant select (id, name, tel, works, show_breakdown, active, created_at) on public.contractors to authenticated;
-- 登録コードの発行：update public.contractors set reg_code_hash = encode(sha256(convert_to('コード（大文字）','UTF8')),'hex'), reg_fails = 0 where id = '業者ID';

-- ===== 本サイト（?c= なし）の相談の受付先（2026-12-08 追加）=====
insert into public.contractors (id, name, works, region, show_breakdown) values ('yanemiru', 'ヤネミル岡山', '["wall","roof","flat"]', true, false) on conflict (id) do nothing;
insert into public.contractor_prices (contractor_id, prices) values ('yanemiru', '{}') on conflict (contractor_id) do nothing;

-- ===== サイトの使われ方の記録（2026-12-14 追加）：どの段階まで進んだかだけ。住所・名前・連絡先・IPは入れない =====
create table if not exists public.events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  ev text not null check (char_length(ev) <= 20),
  c text check (c is null or char_length(c) <= 40),
  x text check (x is null or char_length(x) <= 20),
  m text check (m in ('sp', 'pc'))
);
create index if not exists events_created on public.events (created_at desc);
alter table public.events enable row level security;
revoke all on public.events from anon, authenticated;
grant all on public.events to service_role;
grant usage, select on all sequences in schema public to service_role;
-- 集計の例（直近7日、段階ごとの人数）：
-- select ev, count(*) from public.events where created_at > now() - interval '7 days' and c = 'yanemiru' group by ev order by count(*) desc;
