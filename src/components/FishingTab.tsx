import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FISH_SPECIES, getFishSpriteUrl, RARITY_LABELS } from '../game/fishingData';
import {
  fetchFishingLeaderboardFromDb,
  fetchMyFishingScoreFromDb,
  recordFishingCatchToDb,
  startFishingCastInDb,
  supabase,
} from '../lib/supabase';
import type {
  FishingCatchEvent,
  FishingScoreEntry,
  PierPeerState,
  TwitchAuthUser,
} from '../types';
import { FishingCanvas, type LocalAnglerBroadcast } from './FishingCanvas';

interface FishingTabProps {
  twitchUser: TwitchAuthUser | null;
  authLoading?: boolean;
  onTwitchLogin: () => Promise<void>;
  onTwitchLogout: () => Promise<void>;
  onNotify?: (text: string, isError?: boolean) => void;
}

interface LocalFishingSave {
  totalScore: number;
  totalFish: number;
  discovered: Record<string, number>; // speciesId -> maxCm
}

const LEGACY_SAVE_KEYS = ['mastgor_fishing_stardew_v1', 'mastgor_fishing_stardew_v2'] as const;
const LOCAL_SAVE_KEY = 'mastgor_fishing_stardew_v3';

function clearLegacyLocalSaves(): boolean {
  let cleared = false;
  for (const key of LEGACY_SAVE_KEYS) {
    if (window.localStorage.getItem(key) !== null) {
      window.localStorage.removeItem(key);
      cleared = true;
    }
  }
  return cleared;
}

function readLocalSave(): LocalFishingSave {
  try {
    clearLegacyLocalSaves();
    const raw = window.localStorage.getItem(LOCAL_SAVE_KEY);
    if (!raw) return { totalScore: 0, totalFish: 0, discovered: {} };
    const parsed = JSON.parse(raw) as Partial<LocalFishingSave>;
    return {
      totalScore: Number(parsed.totalScore) || 0,
      totalFish: Number(parsed.totalFish) || 0,
      discovered:
        parsed.discovered && typeof parsed.discovered === 'object' ? parsed.discovered : {},
    };
  } catch {
    return { totalScore: 0, totalFish: 0, discovered: {} };
  }
}

function writeLocalSave(save: LocalFishingSave): void {
  try {
    window.localStorage.setItem(LOCAL_SAVE_KEY, JSON.stringify(save));
  } catch {
    // ignore storage errors
  }
}

function makeClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `guest_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function FishingTab({
  twitchUser,
  authLoading = false,
  onTwitchLogin,
  onTwitchLogout,
  onNotify,
}: FishingTabProps) {
  const [muted, setMuted] = useState(false);
  const [localSave, setLocalSave] = useState<LocalFishingSave>(() => readLocalSave());

  useEffect(() => {
    try {
      if (clearLegacyLocalSaves()) {
        setLocalSave({ totalScore: 0, totalFish: 0, discovered: {} });
      }
    } catch {
      // ignore storage errors
    }
  }, []);
  const [leaderboard, setLeaderboard] = useState<FishingScoreEntry[]>([]);
  const [tableReady, setTableReady] = useState(true);
  const [boardLoading, setBoardLoading] = useState(true);
  const [myScoreEntry, setMyScoreEntry] = useState<FishingScoreEntry | null>(null);
  const [peers, setPeers] = useState<PierPeerState[]>([]);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const clientIdRef = useRef<string>(makeClientId());
  const castIdRef = useRef<string | null>(null);
  const pierChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const peerEventsRef = useRef<Map<string, Partial<PierPeerState>>>(new Map());
  const refreshTimerRef = useRef<number | null>(null);
  const localAnglerRef = useRef<LocalAnglerBroadcast>({ x: 380, phase: 'idle' });

  const playerName = twitchUser?.name || 'Гость';
  const playerAvatarUrl = twitchUser?.avatarUrl;

  const spriteUrls = useMemo(
    () => Object.fromEntries(FISH_SPECIES.map((sp) => [sp.id, getFishSpriteUrl(sp.id)])),
    [],
  );

  const loadLeaderboard = useCallback(async () => {
    try {
      const res = await fetchFishingLeaderboardFromDb(10);
      setTableReady(res.tableReady);
      setLeaderboard(res.top);
      if (res.tableReady && twitchUser) {
        const mine = await fetchMyFishingScoreFromDb([twitchUser.id, twitchUser.authUid]);
        setMyScoreEntry(mine);
      } else if (!twitchUser) {
        setMyScoreEntry(null);
      }
    } catch {
      // keep previous state on network hiccup
    } finally {
      setBoardLoading(false);
    }
  }, [twitchUser]);

  useEffect(() => {
    void loadLeaderboard();
  }, [loadLeaderboard]);

  // Realtime-подписка на общий Топ-10
  useEffect(() => {
    if (!tableReady) return;
    const scheduleRefresh = () => {
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
      }
      refreshTimerRef.current = window.setTimeout(() => {
        refreshTimerRef.current = null;
        void loadLeaderboard();
      }, 300);
    };

    const channel = supabase
      .channel('fishing-scores-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'fishing_scores' },
        scheduleRefresh,
      )
      .subscribe();

    return () => {
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [tableReady, loadLeaderboard]);

  // Кооперативный причал через Supabase Realtime Presence + Broadcast
  useEffect(() => {
    const myId = clientIdRef.current;

    const rebuildPeers = (channel: ReturnType<typeof supabase.channel>) => {
      const raw = channel.presenceState<Record<string, unknown>>();
      const next: PierPeerState[] = [];
      for (const [key, list] of Object.entries(raw)) {
        if (key === myId || !Array.isArray(list) || list.length === 0) continue;
        const first = list[0] as Partial<PierPeerState>;
        const overlay = peerEventsRef.current.get(key) || {};
        next.push({
          clientId: key,
          name: String(overlay.name || first.name || 'Рыбак'),
          avatarUrl: (overlay.avatarUrl || first.avatarUrl) as string | undefined,
          x: Number(overlay.x ?? first.x ?? 320),
          phase: (overlay.phase || first.phase || 'idle') as PierPeerState['phase'],
          bobberX: overlay.bobberX ?? first.bobberX,
          bobberY: overlay.bobberY ?? first.bobberY,
          lastCatchText: overlay.lastCatchText,
          lastCatchAt: overlay.lastCatchAt,
        });
      }
      setPeers(next);
    };

    const channel = supabase.channel('fishing-pier-live', {
      config: {
        presence: { key: myId },
        broadcast: { self: false },
      },
    });

    channel
      .on('presence', { event: 'sync' }, () => {
        rebuildPeers(channel);
      })
      .on('broadcast', { event: 'angler' }, ({ payload }) => {
        const msg = payload as Partial<PierPeerState> & { clientId?: string };
        if (!msg || !msg.clientId || msg.clientId === myId) return;
        const prev = peerEventsRef.current.get(msg.clientId) || {};
        peerEventsRef.current.set(msg.clientId, {
          ...prev,
          ...msg,
          ...(msg.lastCatchText ? { lastCatchAt: Date.now() } : {}),
        });
        rebuildPeers(channel);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void channel.track({
            clientId: myId,
            name: playerName,
            avatarUrl: playerAvatarUrl,
            x: localAnglerRef.current.x,
            phase: localAnglerRef.current.phase,
          });
        }
      });

    pierChannelRef.current = channel;
    return () => {
      pierChannelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [playerName, playerAvatarUrl]);

  const handleLocalStateChange = useCallback(
    (next: LocalAnglerBroadcast) => {
      localAnglerRef.current = next;
      const ch = pierChannelRef.current;
      if (!ch) return;
      void ch.send({
        type: 'broadcast',
        event: 'angler',
        payload: {
          clientId: clientIdRef.current,
          name: playerName,
          avatarUrl: playerAvatarUrl,
          ...next,
        },
      });
    },
    [playerName, playerAvatarUrl],
  );

  const handleCastStart = useCallback(() => {
    castIdRef.current = null;
    if (twitchUser && tableReady) {
      void startFishingCastInDb()
        .then((id) => {
          castIdRef.current = id;
        })
        .catch(() => {
          castIdRef.current = null;
        });
    }
  }, [twitchUser, tableReady]);

  const handleCatch = useCallback(
    (ev: FishingCatchEvent) => {
      if (!twitchUser || !tableReady) {
        setLocalSave((prev) => {
          const next: LocalFishingSave = {
            totalScore: prev.totalScore + ev.points,
            totalFish: prev.totalFish + 1,
            discovered: {
              ...prev.discovered,
              [ev.speciesId]: Math.max(prev.discovered[ev.speciesId] || 0, ev.sizeCm),
            },
          };
          writeLocalSave(next);
          return next;
        });
      }

      if (!twitchUser) {
        setStatusNote('Войдите через Twitch, чтобы очки суммировались в общем Топ-10.');
        return;
      }

      if (!tableReady) return;

      void recordFishingCatchToDb({
        castId: castIdRef.current,
        speciesId: ev.speciesId,
        sizeCm: ev.sizeCm,
        perfect: ev.perfect,
        treasure: ev.treasure,
      })
        .then((res) => {
          setMyScoreEntry((prev) => ({
            userId: twitchUser.id,
            playerName: twitchUser.name,
            avatarUrl: twitchUser.avatarUrl,
            totalScore: res.totalScore,
            totalFish: res.totalFish,
            bestCatchScore: Math.max(prev?.bestCatchScore || 0, res.awardedPoints),
            bestCatchName: prev?.bestCatchName,
            discoveredSpecies: res.discoveredSpecies,
            updatedAt: new Date().toISOString(),
          }));
          setStatusNote(
            res.rank
              ? `Улов засчитан (+${res.awardedPoints}) · Место #${res.rank}`
              : `Улов засчитан (+${res.awardedPoints})`,
          );
          return loadLeaderboard();
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : 'Не удалось записать улов';
          setStatusNote(msg);
          onNotify?.(msg, true);
        });
    },
    [twitchUser, tableReady, loadLeaderboard, onNotify],
  );

  const isOwnEntry = (entry: FishingScoreEntry) =>
    Boolean(
      twitchUser && (entry.userId === twitchUser.id || entry.userId === twitchUser.authUid),
    );

  const useDbStats = Boolean(twitchUser && tableReady);
  const displayedTotalScore = useDbStats ? (myScoreEntry?.totalScore ?? 0) : localSave.totalScore;
  const displayedTotalFish = useDbStats ? (myScoreEntry?.totalFish ?? 0) : localSave.totalFish;

  const discoveredSet = useMemo(() => {
    if (useDbStats) {
      return new Set<string>(myScoreEntry?.discoveredSpecies ?? []);
    }
    return new Set<string>(Object.keys(localSave.discovered));
  }, [useDbStats, localSave.discovered, myScoreEntry]);

  const inTop10 = leaderboard.some(isOwnEntry);
  const onlineCount = peers.length + 1;

  return (
    <div className="page-stack">
      <div className="fishing-layout">
        {/* Левая колонка: кооп-причал и мини-игра Stardew Valley */}
        <section className="panel v3-card is-lagoon fishing-game-panel">
          <div className="panel-header">
            <h2 className="panel-title">Рыбалка с причала</h2>
            <div className="fishing-header-actions">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? 'Включить звук' : 'Выключить звук'}
              >
                {muted ? 'Звук выкл.' : 'Звук вкл.'}
              </button>
            </div>
          </div>

          <div className="fishing-hud fishing-hud-four">
            <div className="fishing-stat">
              <span className="fishing-stat-label">Общий счёт</span>
              <strong className="fishing-stat-val">{displayedTotalScore}</strong>
            </div>
            <div className="fishing-stat">
              <span className="fishing-stat-label">Поймано</span>
              <strong className="fishing-stat-val">{displayedTotalFish}</strong>
            </div>
            <div className="fishing-stat">
              <span className="fishing-stat-label">Коллекция</span>
              <strong className="fishing-stat-val">
                {discoveredSet.size} / {FISH_SPECIES.length}
              </strong>
            </div>
            <div className="fishing-stat">
              <span className="fishing-stat-label">На причале</span>
              <strong className="fishing-stat-val">{onlineCount}</strong>
            </div>
          </div>

          <FishingCanvas
            muted={muted}
            playerName={playerName}
            playerAvatarUrl={playerAvatarUrl}
            peers={peers}
            onCastStart={handleCastStart}
            onCatch={handleCatch}
            onLocalStateChange={handleLocalStateChange}
          />

          <div className="fishing-controls-hint">
            <span>Ходить по причалу: A / D, стрелки или клик по доскам</span>
            <span>Заброс и вываживание: зажми / тапай ЛКМ по воде или Пробел</span>
          </div>

          {statusNote && <div className="fishing-save-note">{statusNote}</div>}

          {/* Коллекция пойманных видов */}
          <div className="fishing-collection">
            <div className="fishing-collection-head">Коллекция улова</div>
            <div className="fishing-collection-grid">
              {FISH_SPECIES.map((sp) => {
                const caught = discoveredSet.has(sp.id);
                const bestCm = localSave.discovered[sp.id];
                return (
                  <div
                    key={sp.id}
                    className={`fish-dex-item is-${sp.rarity} ${caught ? 'is-caught' : ''}`}
                    title={
                      caught
                        ? `${sp.name} (${RARITY_LABELS[sp.rarity]}, база +${sp.basePoints})`
                        : 'Ещё не поймана'
                    }
                  >
                    <img
                      src={spriteUrls[sp.id]}
                      alt={caught ? sp.name : 'Неизвестная рыба'}
                      width={32}
                      height={32}
                      className="fish-dex-sprite"
                    />
                    <span className="fish-dex-name">{caught ? sp.name : '???'}</span>
                    <span className="fish-dex-meta">
                      {caught ? (bestCm ? `${bestCm} см` : `+${sp.basePoints}`) : RARITY_LABELS[sp.rarity]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Правая колонка: Общий Топ-10 */}
        <aside className="panel v3-card is-mango fishing-board-panel">
          <div className="panel-header">
            <h2 className="panel-title">Топ-10</h2>
          </div>

          <div className="fishing-auth-box">
            {authLoading ? (
              <span className="muted">Проверка входа...</span>
            ) : twitchUser ? (
              <div className="fishing-auth-row">
                <div className="twitch-user-chip">
                  {twitchUser.avatarUrl && (
                    <img
                      src={twitchUser.avatarUrl}
                      alt={twitchUser.name}
                      className="twitch-user-avatar"
                    />
                  )}
                  <span className="twitch-user-name">{twitchUser.name}</span>
                </div>
                <button type="button" className="btn btn-sm" onClick={() => void onTwitchLogout()}>
                  Выйти
                </button>
              </div>
            ) : (
              <div className="fishing-auth-guest">
                <p className="muted">
                  Войдите через Twitch, чтобы ваш общий счёт и ник отображались на причале и в Топ-10.
                </p>
                <button
                  type="button"
                  className="btn btn-sm btn-twitch"
                  onClick={() => void onTwitchLogin()}
                >
                  Войти через Twitch
                </button>
              </div>
            )}
          </div>

          {boardLoading ? (
            <p className="muted">Загрузка рейтинга...</p>
          ) : !tableReady ? (
            <div className="fishing-empty-board">
              <p className="muted">
                Таблица рекордов ещё не создана в Supabase. Выполните{' '}
                <code>supabase/fishing_scores.sql</code>, чтобы включить общий Топ-10.
              </p>
              <p className="muted">
                Кооператив на причале уже работает, а ваш счёт пока сохраняется локально.
              </p>
            </div>
          ) : leaderboard.length === 0 ? (
            <div className="fishing-empty-board">
              <p className="muted">Таблица пока пуста — поймайте первую рыбу.</p>
            </div>
          ) : (
            <ol className="leaderboard-list">
              {leaderboard.map((entry, idx) => {
                const rank = idx + 1;
                const mine = isOwnEntry(entry);
                return (
                  <li
                    key={entry.userId}
                    className={`leaderboard-row ${rank <= 3 ? `rank-${rank}` : ''} ${
                      mine ? 'is-mine' : ''
                    }`}
                  >
                    <span className="leaderboard-rank">#{rank}</span>
                    {entry.avatarUrl ? (
                      <img
                        src={entry.avatarUrl}
                        alt=""
                        className="leaderboard-avatar"
                        loading="lazy"
                      />
                    ) : (
                      <span className="leaderboard-avatar is-empty" aria-hidden="true">
                        {entry.playerName.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <div className="leaderboard-who">
                      <span className="leaderboard-name">{entry.playerName}</span>
                      <span className="leaderboard-sub">Уловов: {entry.totalFish}</span>
                    </div>
                    <strong className="leaderboard-score">{entry.totalScore}</strong>
                  </li>
                );
              })}
            </ol>
          )}

          {tableReady && twitchUser && myScoreEntry && !inTop10 && (
            <div className="leaderboard-own-footer">
              <span>Ваш общий счёт</span>
              <strong>{myScoreEntry.totalScore}</strong>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
