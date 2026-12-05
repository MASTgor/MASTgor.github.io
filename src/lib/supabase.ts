import { createClient } from '@supabase/supabase-js';
import type {
  CalendarData,
  FaqItem,
  GameItem,
  GameSource,
  GameStatus,
  NewsItem,
  PlannedStream,
  StreamRecord,
  StreamsHistoryData,
} from '../types';

const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL || 'https://eyipwfytiayodmucaxjq.supabase.co';
const supabasePublishableKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_mE3JYbFFXpDTkEhApsMtMA_St25AW4i';

export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});

interface GameRow {
  id: string;
  name: string;
  year: string | null;
  image: string;
  source: GameSource;
  status: GameStatus;
  checkpoint: string | null;
  last_stream_date: string | null;
  date_from: string | null;
  date_to: string | null;
  vod_url: string | null;
  boosty_url: string | null;
}

interface CalendarEventRow {
  date_key: string;
  game_id: string | null;
  name: string | null;
  year: string | null;
  image: string | null;
  source: GameSource | null;
  title: string | null;
  game: string | null;
  time: string | null;
  note: string | null;
}

interface StreamRow {
  id: string;
  start_ts: number;
  end_ts: number;
  title: string;
  game: string;
  image: string | null;
  vod_url: string | null;
  boosty_url: string | null;
}

interface NewsRow {
  id: string;
  date: string;
  title: string;
  text: string;
}

interface FaqRow {
  q: string;
  a: string;
}

export async function fetchCalendarDataFromDb(): Promise<CalendarData> {
  const [gamesRes, eventsRes] = await Promise.all([
    supabase.from('games').select('*').order('sort_order', { ascending: true }),
    supabase.from('calendar_events').select('*').order('id', { ascending: true }),
  ]);

  if (gamesRes.error) throw gamesRes.error;
  if (eventsRes.error) throw eventsRes.error;

  const games: GameItem[] = ((gamesRes.data || []) as GameRow[]).map((row) => ({
    id: row.id,
    name: row.name,
    year: row.year ?? '',
    image: row.image,
    source: row.source,
    status: row.status,
    ...(row.checkpoint ? { checkpoint: row.checkpoint } : {}),
    ...(row.last_stream_date ? { lastStreamDate: row.last_stream_date } : {}),
    ...(row.date_from ? { dateFrom: row.date_from } : {}),
    ...(row.date_to ? { dateTo: row.date_to } : {}),
    ...(row.vod_url ? { vodUrl: row.vod_url } : {}),
    ...(row.boosty_url ? { boostyUrl: row.boosty_url } : {}),
  }));

  const calendar: Record<string, PlannedStream[]> = {};
  for (const row of (eventsRes.data || []) as CalendarEventRow[]) {
    const entry: PlannedStream = {
      ...(row.game_id ? { id: row.game_id } : {}),
      ...(row.name ? { name: row.name } : {}),
      ...(row.year ? { year: row.year } : {}),
      ...(row.image ? { image: row.image } : {}),
      ...(row.source ? { source: row.source } : {}),
      ...(row.title ? { title: row.title } : {}),
      ...(row.game ? { game: row.game } : {}),
      ...(row.time ? { time: row.time } : {}),
      ...(row.note ? { note: row.note } : {}),
    };
    if (!calendar[row.date_key]) {
      calendar[row.date_key] = [];
    }
    calendar[row.date_key].push(entry);
  }

  return { games, calendar };
}

export async function fetchStreamsFromDb(): Promise<StreamsHistoryData> {
  const { data, error } = await supabase
    .from('streams')
    .select('*')
    .order('start_ts', { ascending: true });

  if (error) throw error;

  const streams: StreamRecord[] = ((data || []) as StreamRow[]).map((row) => ({
    id: row.id,
    start: Number(row.start_ts),
    end: Number(row.end_ts),
    title: row.title,
    game: row.game,
    ...(row.image ? { image: row.image } : {}),
    ...(row.vod_url ? { vodUrl: row.vod_url } : {}),
    ...(row.boosty_url ? { boostyUrl: row.boosty_url } : {}),
  }));

  return { streams };
}

export async function fetchNewsFromDb(): Promise<NewsItem[]> {
  const { data, error } = await supabase
    .from('news')
    .select('id, date, title, text')
    .order('sort_order', { ascending: true });

  if (error) throw error;
  return (data || []) as NewsRow[];
}

export async function fetchFaqFromDb(): Promise<FaqItem[]> {
  const { data, error } = await supabase
    .from('faq')
    .select('q, a')
    .order('sort_order', { ascending: true });

  if (error) throw error;
  return (data || []) as FaqRow[];
}
