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
