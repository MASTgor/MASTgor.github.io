-- 1. Добавляем поле "кто предложил" в таблицу игр
alter table public.games add column if not exists suggested_by text;

-- 2. Обновляем submit_suggestion: запрещаем предлагать игры, которые уже есть в games или suggestions
create or replace function public.submit_suggestion(
  p_author_id text,
  p_author_name text default '',
  p_title text default '',
  p_source text default 'manual',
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
  v_clean_author text := trim(coalesce(p_author_id, ''));
  v_clean_title text := trim(coalesce(p_title, ''));
  v_clean_ext_id text := nullif(trim(coalesce(p_external_id, '')), '');
  v_clean_note text := nullif(trim(coalesce(p_note, '')), '');
  v_existing_game_status text;
  v_existing_sug_author text;
  v_inserted public.suggestions;
begin
  if v_clean_author = '' then
    raise exception 'author_id is required';
  end if;
  if char_length(v_clean_title) < 2 or char_length(v_clean_title) > 120 then
    raise exception 'Название должно быть от 2 до 120 символов';
  end if;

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
  where s.author_id <> v_clean_author
    and (
      (v_clean_ext_id is not null and s.external_id = v_clean_ext_id)
      or lower(trim(s.title)) = lower(v_clean_title)
    )
  limit 1;

  if v_existing_sug_author is not null then
    raise exception 'Эту категорию уже предложили — можно проголосовать за неё';
  end if;

  -- Удаляем предыдущее предложение этого же автора вместе с голосами
  delete from public.suggestions where author_id = v_clean_author;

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
    v_clean_author,
    trim(coalesce(p_author_name, '')),
    v_clean_title,
    coalesce(nullif(trim(p_source), ''), 'manual'),
    v_clean_ext_id,
    nullif(trim(coalesce(p_image, '')), ''),
    case when v_clean_note is null then null else left(v_clean_note, 300) end
  )
  returning * into v_inserted;

  return v_inserted;
end;
$$;

notify pgrst, 'reload schema';
