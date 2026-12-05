-- 1. Игры, шоу и фильмы
create table if not exists public.games (
  id text primary key,
  name text not null,
  year text default '',
  image text not null,
  source text not null check (source in ('twitch', 'kinopoisk')),
  status text not null check (status in ('inprogress', 'planned', 'completed')),
  checkpoint text,
  last_stream_date text,
  date_from text,
  date_to text,
  vod_url text,
  boosty_url text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- 2. Запланированные стримы в календаре
create table if not exists public.calendar_events (
  id bigserial primary key,
  date_key text not null,
  game_id text,
  name text,
  year text,
  image text,
  source text check (source in ('twitch', 'kinopoisk')),
  title text,
  game text,
  time text,
  note text,
  created_at timestamptz not null default now()
);

-- 3. История прошедших стримов
create table if not exists public.streams (
  id text primary key,
  start_ts bigint not null,
  end_ts bigint not null,
  title text not null,
  game text not null,
  image text,
  vod_url text,
  boosty_url text,
  created_at timestamptz not null default now()
);

-- 4. Новости
create table if not exists public.news (
  id text primary key,
  date text not null,
  title text not null,
  text text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- 5. FAQ
create table if not exists public.faq (
  id bigserial primary key,
  q text not null,
  a text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- Включаем RLS (по умолчанию всё закрыто)
alter table public.games enable row level security;
alter table public.calendar_events enable row level security;
alter table public.streams enable row level security;
alter table public.news enable row level security;
alter table public.faq enable row level security;

-- Разрешаем всем только ЧТЕНИЕ (SELECT) через публичный ключ
-- Изменение / удаление возможно только через секретный ключ или админку Supabase
drop policy if exists "Public read games" on public.games;
create policy "Public read games" on public.games for select using (true);

drop policy if exists "Public read calendar_events" on public.calendar_events;
create policy "Public read calendar_events" on public.calendar_events for select using (true);

drop policy if exists "Public read streams" on public.streams;
create policy "Public read streams" on public.streams for select using (true);

drop policy if exists "Public read news" on public.news;
create policy "Public read news" on public.news for select using (true);

drop policy if exists "Public read faq" on public.faq;
create policy "Public read faq" on public.faq for select using (true);

-- Права на таблицы и последовательности для ролей Supabase
grant usage on schema public to anon, authenticated, service_role;
grant select on all tables in schema public to anon, authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
