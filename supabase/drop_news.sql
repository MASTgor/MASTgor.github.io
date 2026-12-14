-- Удаление таблицы новостей из Supabase
-- Выполнить в Supabase Dashboard -> SQL Editor

drop table if exists public.news cascade;

notify pgrst, 'reload schema';
