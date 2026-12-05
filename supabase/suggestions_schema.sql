-- 1. Таблица предложений игр (1 активное предложение на 1 author_id)
create table if not exists public.suggestions (
  id bigserial primary key,
  author_id text not null unique,
  author_name text not null default '',
  title text not null check (char_length(trim(title)) between 2 and 120),
  source text not null default 'manual' check (source in ('twitch', 'kinopoisk', 'manual')),
  external_id text,
  image text,
  note text check (note is null or char_length(note) <= 300),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected', 'done')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Таблица голосов (лайк +1 / дизлайк -1, 1 голос на 1 зрителя за 1 предложение)
create table if not exists public.suggestion_votes (
  suggestion_id bigint not null references public.suggestions(id) on delete cascade,
  voter_id text not null,
  vote smallint not null check (vote in (-1, 1)),
  created_at timestamptz not null default now(),
  primary key (suggestion_id, voter_id)
);

-- 3. Представление с подсчётом лайков, дизлайков и рейтинга
create or replace view public.suggestions_feed as
select
  s.id,
  s.author_id,
  s.author_name,
  s.title,
  s.source,
  s.external_id,
  s.image,
  s.note,
  s.status,
  s.created_at,
  s.updated_at,
  coalesce(sum(case when v.vote = 1 then 1 else 0 end), 0)::integer as likes_count,
  coalesce(sum(case when v.vote = -1 then 1 else 0 end), 0)::integer as dislikes_count,
  coalesce(sum(v.vote), 0)::integer as score
from public.suggestions s
left join public.suggestion_votes v on v.suggestion_id = s.id
group by s.id;

-- 4. RPC: отправить предложение (удаляет предыдущее предложение этого автора вместе с голосами)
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
  v_clean_note text := nullif(trim(coalesce(p_note, '')), '');
  v_inserted public.suggestions;
begin
  if v_clean_author = '' then
    raise exception 'author_id is required';
  end if;
  if char_length(v_clean_title) < 2 or char_length(v_clean_title) > 120 then
    raise exception 'title must be between 2 and 120 characters';
  end if;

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
    nullif(trim(coalesce(p_external_id, '')), ''),
    nullif(trim(coalesce(p_image, '')), ''),
    case when v_clean_note is null then null else left(v_clean_note, 300) end
  )
  returning * into v_inserted;

  return v_inserted;
end;
$$;

-- 5. RPC: проголосовать (+1 лайк, -1 дизлайк, 0 снять голос)
create or replace function public.vote_suggestion(
  p_suggestion_id bigint,
  p_voter_id text,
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
  v_clean_voter text := trim(coalesce(p_voter_id, ''));
  v_current smallint;
begin
  if v_clean_voter = '' then
    raise exception 'voter_id is required';
  end if;
  if p_vote not in (-1, 0, 1) then
    raise exception 'vote must be -1, 0, or 1';
  end if;

  if p_vote = 0 then
    delete from public.suggestion_votes
    where suggestion_id = p_suggestion_id and voter_id = v_clean_voter;
    v_current := 0;
  else
    insert into public.suggestion_votes (suggestion_id, voter_id, vote)
    values (p_suggestion_id, v_clean_voter, p_vote)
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

-- 6. RLS и права
alter table public.suggestions enable row level security;
alter table public.suggestion_votes enable row level security;

drop policy if exists "Public read suggestions" on public.suggestions;
create policy "Public read suggestions" on public.suggestions for select using (true);

drop policy if exists "Public read suggestion_votes" on public.suggestion_votes;
create policy "Public read suggestion_votes" on public.suggestion_votes for select using (true);

grant usage on schema public to anon, authenticated, service_role;
grant select on public.suggestions, public.suggestion_votes, public.suggestions_feed to anon, authenticated;
grant all on public.suggestions, public.suggestion_votes to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on function public.submit_suggestion(text, text, text, text, text, text, text) to anon, authenticated, service_role;
grant execute on function public.vote_suggestion(bigint, text, smallint) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
