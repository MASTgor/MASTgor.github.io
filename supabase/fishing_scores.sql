-- Таблицы и RPC для кооперативной рыбалки в стиле Stardew Valley (общий счёт Топ-10)
-- Выполнить в Supabase Dashboard -> SQL Editor

-- 1. Активные забросы (серверная проверка времени и защита от спама запросами)
create table if not exists public.fishing_casts (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  auth_uid uuid not null,
  started_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists fishing_casts_auth_idx
  on public.fishing_casts (auth_uid, started_at desc);

-- 2. Общий рейтинг рыбаков (1 Twitch-аккаунт = 1 строка с общим счётом)
create table if not exists public.fishing_scores (
  user_id text primary key,
  player_name text not null,
  avatar_url text,
  total_score integer not null default 0 check (total_score >= 0),
  total_fish integer not null default 0 check (total_fish >= 0),
  best_catch_score integer not null default 0 check (best_catch_score >= 0),
  best_catch_name text,
  discovered_species text[] not null default '{}',
  updated_at timestamptz not null default now()
);

create index if not exists fishing_scores_total_idx
  on public.fishing_scores (total_score desc, updated_at asc);

alter table public.fishing_casts enable row level security;
alter table public.fishing_scores enable row level security;

-- Публичное чтение Топ-10; все записи идут строго через SECURITY DEFINER RPC
drop policy if exists "Public read fishing_scores" on public.fishing_scores;
create policy "Public read fishing_scores"
  on public.fishing_scores
  for select
  to anon, authenticated
  using (true);

-- 3. RPC: регистрация начала заброса
create or replace function public.start_fishing_cast()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_user_id text;
  v_cast_id uuid;
begin
  if v_uid is null then
    raise exception 'Нужно войти через Twitch';
  end if;

  v_user_id := coalesce(public.get_auth_twitch_id(v_uid), v_uid::text);

  -- Чистим старые забросы старше 12 часов
  delete from public.fishing_casts
  where started_at < now() - interval '12 hours';

  insert into public.fishing_casts (user_id, auth_uid)
  values (v_user_id, v_uid)
  returning id into v_cast_id;

  return v_cast_id;
end;
$$;

-- 4. RPC: засчитать пойманную рыбу (очки считаются на сервере по виду и размеру!)
create or replace function public.record_fishing_catch(
  p_cast_id uuid default null,
  p_species_id text default '',
  p_size_cm integer default 15,
  p_perfect boolean default false,
  p_treasure boolean default false
)
returns table (
  total_score integer,
  total_fish integer,
  awarded_points integer,
  discovered_species text[],
  rank integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_user_id text;
  v_player_name text;
  v_avatar_url text;
  v_started_at timestamptz;
  v_elapsed_sec numeric;
  v_sp_id text := lower(trim(coalesce(p_species_id, '')));
  v_sp_name text;
  v_base_pts integer;
  v_min_cm integer;
  v_max_cm integer;
  v_clean_cm integer;
  v_ratio numeric;
  v_awarded integer;
  v_new_total integer;
  v_new_fish integer;
  v_new_species text[];
  v_rank integer;
begin
  if v_uid is null then
    raise exception 'Нужно войти через Twitch, чтобы сохранять улов';
  end if;

  if p_cast_id is null then
    raise exception 'Сессия заброса не найдена';
  end if;

  -- Серверный справочник видов (клиент не может подделать очки)
  case v_sp_id
    when 'trout'        then v_sp_name := 'Форель';              v_base_pts := 15;  v_min_cm := 18; v_max_cm := 36;
    when 'clownfish'    then v_sp_name := 'Рыба-клоун';          v_base_pts := 25;  v_min_cm := 10; v_max_cm := 20;
    when 'starfish'     then v_sp_name := 'Морская звезда';      v_base_pts := 35;  v_min_cm := 14; v_max_cm := 28;
    when 'pufferfish'   then v_sp_name := 'Рыба-фугу';           v_base_pts := 50;  v_min_cm := 16; v_max_cm := 32;
    when 'crab'         then v_sp_name := 'Береговой краб';      v_base_pts := 65;  v_min_cm := 16; v_max_cm := 34;
    when 'eel'          then v_sp_name := 'Морской угорь';       v_base_pts := 80;  v_min_cm := 55; v_max_cm := 120;
    when 'tuna'         then v_sp_name := 'Тунец';               v_base_pts := 115; v_min_cm := 70; v_max_cm := 145;
    when 'octopus'      then v_sp_name := 'Осьминог';            v_base_pts := 140; v_min_cm := 40; v_max_cm := 90;
    when 'lobster'      then v_sp_name := 'Королевский лобстер'; v_base_pts := 165; v_min_cm := 32; v_max_cm := 64;
    when 'seahorse'     then v_sp_name := 'Золотой конёк';       v_base_pts := 185; v_min_cm := 14; v_max_cm := 28;
    when 'oyster_pearl' then v_sp_name := 'Жемчужина';           v_base_pts := 220; v_min_cm := 10; v_max_cm := 18;
    when 'pudding'      then v_sp_name := 'Золотой пудинг';      v_base_pts := 260; v_min_cm := 18; v_max_cm := 32;
    else
      raise exception 'Неизвестный вид улова';
  end case;

  select c.started_at
  into v_started_at
  from public.fishing_casts c
  where c.id = p_cast_id
    and c.auth_uid = v_uid
    and c.completed_at is null
  for update;

  if v_started_at is null then
    raise exception 'Заброс уже засчитан или недействителен';
  end if;

  v_elapsed_sec := extract(epoch from (now() - v_started_at));
  -- Минимальное время ожидания поклёвки + вываживания ~3 сек
  if v_elapsed_sec < 2.5 or v_elapsed_sec > 180 then
    raise exception 'Некорректное время вываживания';
  end if;

  update public.fishing_casts
  set completed_at = now()
  where id = p_cast_id;

  v_clean_cm := greatest(v_min_cm, least(v_max_cm, coalesce(p_size_cm, v_min_cm)));
  v_ratio := case
    when v_max_cm > v_min_cm then (v_clean_cm - v_min_cm)::numeric / (v_max_cm - v_min_cm)::numeric
    else 0.5
  end;

  v_awarded := v_base_pts + round(v_base_pts * 0.25 * v_ratio)::integer;
  if coalesce(p_perfect, false) then
    v_awarded := round(v_awarded * 1.5)::integer;
  end if;
  if coalesce(p_treasure, false) then
    v_awarded := v_awarded + 90;
  end if;

  v_user_id := coalesce(public.get_auth_twitch_id(v_uid), v_uid::text);

  select
    coalesce(
      nullif(trim(u.raw_user_meta_data->>'preferred_username'), ''),
      nullif(trim(u.raw_user_meta_data->>'nickname'), ''),
      nullif(trim(u.raw_user_meta_data->>'name'), ''),
      nullif(trim(u.raw_user_meta_data->>'full_name'), ''),
      nullif(trim(u.raw_user_meta_data->>'user_name'), ''),
      'Рыбак'
    ),
    coalesce(
      nullif(trim(u.raw_user_meta_data->>'avatar_url'), ''),
      nullif(trim(u.raw_user_meta_data->>'picture'), '')
    )
  into v_player_name, v_avatar_url
  from auth.users u
  where u.id = v_uid;

  insert into public.fishing_scores (
    user_id,
    player_name,
    avatar_url,
    total_score,
    total_fish,
    best_catch_score,
    best_catch_name,
    discovered_species,
    updated_at
  )
  values (
    v_user_id,
    v_player_name,
    v_avatar_url,
    v_awarded,
    1,
    v_awarded,
    v_sp_name,
    array[v_sp_id],
    now()
  )
  on conflict (user_id)
  do update set
    player_name = excluded.player_name,
    avatar_url = excluded.avatar_url,
    total_score = public.fishing_scores.total_score + v_awarded,
    total_fish = public.fishing_scores.total_fish + 1,
    best_catch_score = greatest(public.fishing_scores.best_catch_score, v_awarded),
    best_catch_name = case
      when v_awarded >= public.fishing_scores.best_catch_score then v_sp_name
      else public.fishing_scores.best_catch_name
    end,
    discovered_species = case
      when v_sp_id = any(public.fishing_scores.discovered_species) then public.fishing_scores.discovered_species
      else array_append(public.fishing_scores.discovered_species, v_sp_id)
    end,
    updated_at = now()
  returning
    public.fishing_scores.total_score,
    public.fishing_scores.total_fish,
    public.fishing_scores.discovered_species
  into v_new_total, v_new_fish, v_new_species;

  select count(*)::integer + 1
  into v_rank
  from public.fishing_scores fs
  where fs.total_score > v_new_total;

  return query select v_new_total, v_new_fish, v_awarded, v_new_species, v_rank;
end;
$$;

revoke execute on function public.start_fishing_cast() from public, anon;
revoke execute on function public.record_fishing_catch(uuid, text, integer, boolean, boolean) from public, anon;

grant usage on schema public to anon, authenticated, service_role;
grant select on table public.fishing_scores to anon, authenticated;
grant all on table public.fishing_scores, public.fishing_casts to service_role;
grant execute on function public.start_fishing_cast() to authenticated, service_role;
grant execute on function public.record_fishing_catch(uuid, text, integer, boolean, boolean) to authenticated, service_role;

-- Включаем Realtime для Топ-10
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'fishing_scores'
  ) then
    alter publication supabase_realtime add table public.fishing_scores;
  end if;
end $$;

notify pgrst, 'reload schema';
