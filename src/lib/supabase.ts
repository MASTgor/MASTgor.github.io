import { createClient, type User } from '@supabase/supabase-js';
import type {
  CalendarData,
  FaqItem,
  FishingScoreEntry,
  GameItem,
  GameSource,
  GameStatus,
  PlannedStream,
  StreamRecord,
  StreamsHistoryData,
  SuggestionItem,
  SuggestionSource,
  SuggestionStatus,
  TabId,
  TwitchAuthUser,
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
    detectSessionInUrl: true,
    flowType: 'pkce',
  },
});

export function extractTwitchUser(user: User | null | undefined): TwitchAuthUser | null {
  if (!user) return null;
  const meta = (user.user_metadata || {}) as Record<string, unknown>;
  const idCandidates = [meta.provider_id, meta.sub];
  const rawTwitchId = idCandidates.find(
    (v) => (typeof v === 'string' || typeof v === 'number') && String(v).trim().length > 0,
  );
  const nameCandidates = [
    meta.preferred_username,
    meta.nickname,
    meta.name,
    meta.full_name,
    meta.user_name,
  ];
  const rawName = nameCandidates.find(
    (v): v is string => typeof v === 'string' && v.trim().length > 0,
  );
  const avatarCandidates = [meta.avatar_url, meta.picture];
  const rawAvatar = avatarCandidates.find(
    (v): v is string => typeof v === 'string' && v.trim().length > 0,
  );
  return {
    id: rawTwitchId !== undefined ? String(rawTwitchId).trim() : user.id,
    authUid: user.id,
    name: rawName ? rawName.trim() : 'Зритель',
    ...(rawAvatar ? { avatarUrl: rawAvatar.trim() } : {}),
  };
}

export async function signInWithTwitch(returnTab: TabId = 'suggestions'): Promise<void> {
  try {
    window.sessionStorage.setItem('mastgor_post_auth_tab', returnTab);
  } catch {
    // ignore storage errors
  }
  const redirectTo = `${window.location.origin}${window.location.pathname}`;
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'twitch',
    options: {
      redirectTo,
    },
  });
  if (error) throw error;
}

export async function signOutTwitch(): Promise<void> {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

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
  suggested_by: string | null;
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
  suggested_by: string | null;
}

interface FaqRow {
  q: string;
  a: string;
}

interface SuggestionFeedRow {
  id: number;
  author_id: string;
  author_name: string;
  title: string;
  source: SuggestionSource;
  external_id: string | null;
  image: string | null;
  note: string | null;
  status: SuggestionStatus;
  created_at: string;
  updated_at: string;
  likes_count: number;
  dislikes_count: number;
  score: number;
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
    ...(row.suggested_by ? { suggestedBy: row.suggested_by } : {}),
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
    ...(row.suggested_by ? { suggestedBy: row.suggested_by } : {}),
  }));

  return { streams };
}

export async function fetchFaqFromDb(): Promise<FaqItem[]> {
  const { data, error } = await supabase
    .from('faq')
    .select('q, a')
    .order('sort_order', { ascending: true });

  if (error) throw error;
  return (data || []) as FaqRow[];
}

export async function fetchSuggestionsFromDb(): Promise<SuggestionItem[]> {
  const { data, error } = await supabase
    .from('suggestions_feed')
    .select('*')
    .order('score', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) throw error;
  return ((data || []) as SuggestionFeedRow[]).map((row) => ({
    id: Number(row.id),
    authorId: row.author_id,
    authorName: row.author_name || 'Зритель',
    title: row.title,
    source: row.source,
    ...(row.external_id ? { externalId: row.external_id } : {}),
    ...(row.image ? { image: row.image } : {}),
    ...(row.note ? { note: row.note } : {}),
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    likesCount: Number(row.likes_count || 0),
    dislikesCount: Number(row.dislikes_count || 0),
    score: Number(row.score || 0),
  }));
}

export async function fetchMySuggestionVotes(
  voterIds: string[],
): Promise<Record<number, -1 | 1>> {
  const uniqueIds = Array.from(new Set(voterIds.filter(Boolean)));
  if (uniqueIds.length === 0) return {};

  const { data, error } = await supabase
    .from('suggestion_votes')
    .select('suggestion_id, vote')
    .in('voter_id', uniqueIds);

  if (error) throw error;
  const map: Record<number, -1 | 1> = {};
  for (const row of (data || []) as Array<{ suggestion_id: number; vote: number }>) {
    if (row.vote === 1 || row.vote === -1) {
      map[Number(row.suggestion_id)] = row.vote;
    }
  }
  return map;
}

export interface ViewerSuggestionInput {
  title: string;
  source: GameSource;
  externalId: string;
  image: string;
}

export async function submitMySuggestion(input: ViewerSuggestionInput): Promise<void> {
  const { error } = await supabase.rpc('submit_my_suggestion', {
    p_title: input.title.trim(),
    p_source: input.source,
    p_external_id: input.externalId || null,
    p_image: input.image || null,
    p_note: null,
  });
  if (error) throw new Error(error.message);
}

export async function deleteMySuggestion(): Promise<void> {
  const { error } = await supabase.rpc('delete_my_suggestion');
  if (error) throw new Error(error.message);
}

export async function voteMySuggestion(
  suggestionId: number,
  vote: -1 | 0 | 1,
): Promise<{
  likesCount: number;
  dislikesCount: number;
  score: number;
  myVote: -1 | 0 | 1;
} | null> {
  const { data, error } = await supabase.rpc('vote_my_suggestion', {
    p_suggestion_id: suggestionId,
    p_vote: vote,
  });
  if (error) throw new Error(error.message);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return null;
  return {
    likesCount: Number(row.likes_count || 0),
    dislikesCount: Number(row.dislikes_count || 0),
    score: Number(row.score || 0),
    myVote: (Number(row.my_vote) === 1 ? 1 : Number(row.my_vote) === -1 ? -1 : 0) as -1 | 0 | 1,
  };
}

interface FishingScoreRow {
  user_id: string;
  player_name: string;
  avatar_url: string | null;
  total_score: number;
  total_fish: number;
  best_catch_score: number;
  best_catch_name: string | null;
  discovered_species: string[] | null;
  updated_at: string;
}

export interface FishingLeaderboardResult {
  top: FishingScoreEntry[];
  tableReady: boolean;
}

function mapFishingRow(row: FishingScoreRow): FishingScoreEntry {
  return {
    userId: row.user_id,
    playerName: row.player_name || 'Рыбак',
    ...(row.avatar_url ? { avatarUrl: row.avatar_url } : {}),
    totalScore: Number(row.total_score || 0),
    totalFish: Number(row.total_fish || 0),
    bestCatchScore: Number(row.best_catch_score || 0),
    ...(row.best_catch_name ? { bestCatchName: row.best_catch_name } : {}),
    discoveredSpecies: Array.isArray(row.discovered_species) ? row.discovered_species : [],
    updatedAt: row.updated_at,
  };
}

export async function fetchFishingLeaderboardFromDb(
  limit = 10,
): Promise<FishingLeaderboardResult> {
  const { data, error } = await supabase
    .from('fishing_scores')
    .select(
      'user_id, player_name, avatar_url, total_score, total_fish, best_catch_score, best_catch_name, discovered_species, updated_at',
    )
    .order('total_score', { ascending: false })
    .order('updated_at', { ascending: true })
    .limit(limit);

  if (error) {
    if (
      error.code === '42P01' ||
      error.code === '42703' ||
      error.message.toLowerCase().includes('fishing_scores')
    ) {
      return { top: [], tableReady: false };
    }
    throw error;
  }

  return {
    tableReady: true,
    top: ((data || []) as FishingScoreRow[]).map(mapFishingRow),
  };
}

export async function fetchMyFishingScoreFromDb(
  userIds: string[],
): Promise<FishingScoreEntry | null> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return null;

  const { data, error } = await supabase
    .from('fishing_scores')
    .select(
      'user_id, player_name, avatar_url, total_score, total_fish, best_catch_score, best_catch_name, discovered_species, updated_at',
    )
    .in('user_id', uniqueIds)
    .order('total_score', { ascending: false })
    .limit(1);

  if (error || !data || data.length === 0) return null;
  return mapFishingRow(data[0] as FishingScoreRow);
}

export async function startFishingCastInDb(): Promise<string | null> {
  const { data, error } = await supabase.rpc('start_fishing_cast');
  if (error) return null;
  return typeof data === 'string' ? data : null;
}

export async function recordFishingCatchToDb(input: {
  castId: string | null;
  speciesId: string;
  sizeCm: number;
  perfect: boolean;
  treasure: boolean;
}): Promise<{
  totalScore: number;
  totalFish: number;
  awardedPoints: number;
  discoveredSpecies: string[];
  rank: number | null;
}> {
  const { data, error } = await supabase.rpc('record_fishing_catch', {
    p_cast_id: input.castId,
    p_species_id: input.speciesId,
    p_size_cm: Math.max(1, Math.round(input.sizeCm)),
    p_perfect: input.perfect,
    p_treasure: input.treasure,
  });
  if (error) throw new Error(error.message);
  const row = Array.isArray(data) ? data[0] : data;
  return {
    totalScore: Number(row?.total_score ?? 0),
    totalFish: Number(row?.total_fish ?? 0),
    awardedPoints: Number(row?.awarded_points ?? 0),
    discoveredSpecies: Array.isArray(row?.discovered_species) ? row.discovered_species : [],
    rank: row?.rank != null ? Number(row.rank) : null,
  };
}
