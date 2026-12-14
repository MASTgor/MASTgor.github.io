-- Миграция: авторизация зрителей через Twitch (Supabase Auth) для предложки и голосования
-- Выполнить в Supabase Dashboard -> SQL Editor

-- 1. Вспомогательная функция: получить стабильный Twitch ID пользователя (совпадает с ID в расширении Twitch)
create or replace function public.get_auth_twitch_id(p_uid uuid)
returns text
language sql
security definer
set search_path = public
as $$
  select coalesce(
    nullif(trim(u.raw_user_meta_data->>'provider_id'), ''),
    nullif(trim(u.raw_user_meta_data->>'sub'), ''),
    p_uid::text
  )
  from auth.users u
  where u.id = p_uid;
$$;

revoke execute on function public.get_auth_twitch_id(uuid) from public, anon, authenticated;

-- 2. RPC для авторизованного зрителя: предложить игру / фильм (1 аккаунт = 1 активное предложение)
create or replace function public.submit_my_suggestion(
  p_title text default '',
  p_source text default 'twitch',
  p_external_id text default null,
  p_image text default null,
  p_note text default null
)
returns public.suggestions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_author_id text;
  v_author_name text;
  v_clean_title text := trim(coalesce(p_title, ''));
  v_clean_source text := coalesce(nullif(trim(p_source), ''), 'twitch');
  v_clean_ext_id text := nullif(trim(coalesce(p_external_id, '')), '');
  v_clean_note text := nullif(trim(coalesce(p_note, '')), '');
  v_existing_game_status text;
  v_existing_sug_author text;
  v_inserted public.suggestions;
begin
  if v_uid is null then
    raise exception 'Нужно войти через Twitch, чтобы предложить категорию';
  end if;

  if v_clean_source not in ('twitch', 'kinopoisk', 'manual') then
    v_clean_source := 'manual';
  end if;

  if char_length(v_clean_title) < 2 or char_length(v_clean_title) > 120 then
    raise exception 'Название должно быть от 2 до 120 символов';
  end if;

  v_author_id := coalesce(public.get_auth_twitch_id(v_uid), v_uid::text);

  -- Берём никнейм напрямую из метаданных Twitch в auth.users (клиент не может его подделать)
  select coalesce(
    nullif(trim(u.raw_user_meta_data->>'preferred_username'), ''),
    nullif(trim(u.raw_user_meta_data->>'nickname'), ''),
    nullif(trim(u.raw_user_meta_data->>'name'), ''),
    nullif(trim(u.raw_user_meta_data->>'full_name'), ''),
    nullif(trim(u.raw_user_meta_data->>'user_name'), ''),
    'Зритель'
  )
  into v_author_name
  from auth.users u
  where u.id = v_uid;

  v_author_name := coalesce(nullif(trim(v_author_name), ''), 'Зритель');

  -- Проверка дубликата в "Игры и просмотр"
  select g.status
  into v_existing_game_status
  from public.games g
  where (v_clean_ext_id is not null and g.id = v_clean_ext_id)
     or lower(trim(g.name)) = lower(v_clean_title)
  limit 1;

  if v_existing_game_status is not null then
    if v_existing_game_status = 'completed' then
      raise exception 'Эта категория уже пройдена на стриме';
    elsif v_existing_game_status = 'inprogress' then
      raise exception 'Эту категорию мы уже проходим сейчас';
    else
      raise exception 'Эта категория уже есть в планах («Игры и просмотр»)';
    end if;
  end if;

  -- Проверка дубликата в "Предложка" (у других зрителей)
  select s.author_name
  into v_existing_sug_author
  from public.suggestions s
  where s.author_id <> v_author_id
    and s.author_id <> v_uid::text
    and (
      (v_clean_ext_id is not null and s.external_id = v_clean_ext_id)
      or lower(trim(s.title)) = lower(v_clean_title)
    )
  limit 1;

  if v_existing_sug_author is not null then
    raise exception 'Эту категорию уже предложили — можно проголосовать за неё';
  end if;

  -- Удаляем предыдущее предложение этого же пользователя вместе с голосами (1 аккаунт = 1 предложение)
  delete from public.suggestions where author_id in (v_author_id, v_uid::text);

  insert into public.suggestions (
    author_id,
    author_name,
    title,
    source,
    external_id,
    image,
    note
  )
  values (
    v_author_id,
    v_author_name,
    v_clean_title,
    v_clean_source,
    v_clean_ext_id,
    nullif(trim(coalesce(p_image, '')), ''),
    case when v_clean_note is null then null else left(v_clean_note, 300) end
  )
  returning * into v_inserted;

  return v_inserted;
end;
$$;

-- 3. RPC для авторизованного зрителя: удалить своё предложение
create or replace function public.delete_my_suggestion()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_author_id text;
begin
  if v_uid is null then
    raise exception 'Нужно войти через Twitch';
  end if;

  v_author_id := coalesce(public.get_auth_twitch_id(v_uid), v_uid::text);
  delete from public.suggestions where author_id in (v_author_id, v_uid::text);
end;
$$;

-- 4. RPC для авторизованного зрителя: проголосовать (+1, -1, 0 снять голос)
create or replace function public.vote_my_suggestion(
  p_suggestion_id bigint,
  p_vote smallint
)
returns table (
  likes_count integer,
  dislikes_count integer,
  score integer,
  my_vote smallint
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_voter_id text;
  v_current smallint;
begin
  if v_uid is null then
    raise exception 'Нужно войти через Twitch, чтобы голосовать';
  end if;

  if p_vote not in (-1, 0, 1) then
    raise exception 'Некорректное значение голоса';
  end if;

  v_voter_id := coalesce(public.get_auth_twitch_id(v_uid), v_uid::text);

  if p_vote = 0 then
    delete from public.suggestion_votes
    where suggestion_id = p_suggestion_id and voter_id in (v_voter_id, v_uid::text);
    v_current := 0;
  else
    delete from public.suggestion_votes
    where suggestion_id = p_suggestion_id and voter_id = v_uid::text and v_voter_id <> v_uid::text;

    insert into public.suggestion_votes (suggestion_id, voter_id, vote)
    values (p_suggestion_id, v_voter_id, p_vote)
    on conflict (suggestion_id, voter_id)
    do update set vote = excluded.vote;
    v_current := p_vote;
  end if;

  return query
  select
    coalesce(sum(case when v.vote = 1 then 1 else 0 end), 0)::integer,
    coalesce(sum(case when v.vote = -1 then 1 else 0 end), 0)::integer,
    coalesce(sum(v.vote), 0)::integer,
    v_current
  from public.suggestion_votes v
  where v.suggestion_id = p_suggestion_id;
end;
$$;

-- 5. Права на выполнение новых RPC — только для авторизованных пользователей (authenticated) и service_role
revoke execute on function public.submit_my_suggestion(text, text, text, text, text) from public, anon;
revoke execute on function public.delete_my_suggestion() from public, anon;
revoke execute on function public.vote_my_suggestion(bigint, smallint) from public, anon;

grant execute on function public.submit_my_suggestion(text, text, text, text, text) to authenticated, service_role;
grant execute on function public.delete_my_suggestion() to authenticated, service_role;
grant execute on function public.vote_my_suggestion(bigint, smallint) to authenticated, service_role;

-- Возвращаем доступ для расширения Twitch (если расширение ещё используется параллельно с сайтом).
-- Если расширение отключите полностью, эти две строки можно заменить на revoke ... from anon, authenticated;
grant execute on function public.submit_suggestion(text, text, text, text, text, text, text) to anon, authenticated, service_role;
grant execute on function public.vote_suggestion(bigint, text, smallint) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
