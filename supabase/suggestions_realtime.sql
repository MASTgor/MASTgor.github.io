-- Включаем Supabase Realtime для live-обновления предложки и голосов во время стрима
-- Выполнить в Supabase Dashboard -> SQL Editor

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'suggestions'
  ) then
    alter publication supabase_realtime add table public.suggestions;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'suggestion_votes'
  ) then
    alter publication supabase_realtime add table public.suggestion_votes;
  end if;
end
$$;
