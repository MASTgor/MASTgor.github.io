export type GameStatus = 'inprogress' | 'planned' | 'completed';
export type GameSource = 'twitch' | 'kinopoisk';
export type SuggestionStatus = 'pending' | 'accepted' | 'rejected' | 'done';
export type SuggestionSource = 'twitch' | 'kinopoisk' | 'manual';

export interface SuggestionItem {
  id: number;
  authorId: string;
  authorName: string;
  title: string;
  source: SuggestionSource;
  externalId?: string;
  image?: string;
  note?: string;
  status: SuggestionStatus;
  createdAt: string;
  updatedAt: string;
  likesCount: number;
  dislikesCount: number;
  score: number;
}

export interface GameItem {
  id: string;
  name: string;
  year?: string;
  image: string;
  source: GameSource;
  status: GameStatus;
  checkpoint?: string;
  lastStreamDate?: string;
  dateFrom?: string;
  dateTo?: string;
  vodUrl?: string;
  boostyUrl?: string;
  suggestedBy?: string;
}

export interface PlannedStream {
  id?: string;
  name?: string;
  year?: string;
  image?: string;
  source?: GameSource;
  title?: string;
  game?: string;
  time?: string;
  note?: string;
}

export interface CalendarData {
  games: GameItem[];
  calendar: Record<string, PlannedStream[] | PlannedStream | string>;
}

export interface StreamRecord {
  id: string;
  start: number;
  end: number;
  title: string;
  game: string;
  image?: string;
  vodUrl?: string;
  boostyUrl?: string;
  suggestedBy?: string;
}

export interface StreamsHistoryData {
  streams: StreamRecord[];
}

export interface FaqItem {
  q: string;
  a: string;
}

export type TabId = 'home' | 'games' | 'calendar' | 'suggestions' | 'fishing';

export interface FishingScoreEntry {
  userId: string;
  playerName: string;
  avatarUrl?: string;
  totalScore: number;
  totalFish: number;
  bestCatchScore: number;
  bestCatchName?: string;
  discoveredSpecies: string[];
  updatedAt: string;
}

export interface FishingCatchEvent {
  speciesId: string;
  speciesName: string;
  rarity: 'common' | 'uncommon' | 'rare' | 'legend';
  sizeCm: number;
  points: number;
  perfect: boolean;
  treasure: boolean;
}

export type AnglerPhase = 'idle' | 'charging' | 'waiting' | 'bite' | 'reeling';

export interface PierPeerState {
  clientId: string;
  name: string;
  avatarUrl?: string;
  x: number;
  phase: AnglerPhase;
  bobberX?: number;
  bobberY?: number;
  lastCatchText?: string;
  lastCatchAt?: number;
}

export interface TwitchLiveState {
  status: 'loading' | 'live' | 'offline';
  uptimeText?: string;
}

export interface TwitchAuthUser {
  id: string;
  authUid: string;
  name: string;
  avatarUrl?: string;
}
