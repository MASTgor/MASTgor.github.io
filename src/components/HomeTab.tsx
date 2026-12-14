import { useMemo, useState } from 'react';
import type {
  FaqItem,
  GameItem,
  PlannedStream,
  StreamRecord,
  TwitchLiveState,
} from '../types';
import {
  findNextStreamDate,
  formatDateRu,
  formatDateTimeRu,
  formatDuration,
  normalizeForMatch,
  normalizePlannedEntries,
  parseStreamTitle,
  toDateKey,
} from '../utils/format';
import { FaqEditorModal } from './AdminModals';
import { GameDetailsModal } from './GameDetailsModal';
import { PixelLoader } from './PixelLoader';
import { SnakeWidget } from './SnakeWidget';

interface HomeTabProps {
  games: GameItem[];
  streams: StreamRecord[];
  calendar: Record<string, PlannedStream[] | PlannedStream | string>;
  faq: FaqItem[];
  loading?: boolean;
  liveState: TwitchLiveState;
  isAdmin?: boolean;
  onSaveFaq?: (next: FaqItem[]) => void;
  onOpenDate?: (dateKey: string) => void;
}

export function HomeTab({
  games,
  streams,
  calendar,
  faq,
  loading = false,
  liveState,
  isAdmin = false,
  onSaveFaq,
  onOpenDate,
}: HomeTabProps) {
  const [previewError, setPreviewError] = useState(false);
  const [selectedGame, setSelectedGame] = useState<GameItem | null>(null);
  const [editingFaq, setEditingFaq] = useState<{
    item: FaqItem | null;
    idx: number;
    isNew: boolean;
  } | null>(null);

  const inProgress = useMemo(() => games.filter((g) => g.status === 'inprogress'), [games]);
  const latestStream = useMemo(
    () => (streams.length > 0 ? [...streams].sort((a, b) => b.start - a.start)[0] : null),
    [streams],
  );

  // Только 1 ближайший запланированный день (>= сегодня)
  const nearestPlannedDay = useMemo(() => {
    const todayKey = toDateKey(Date.now());
    const upcoming = Object.entries(calendar)
      .filter(([dateKey, raw]) => dateKey >= todayKey && normalizePlannedEntries(raw).length > 0)
      .sort(([a], [b]) => a.localeCompare(b));
    if (upcoming.length === 0) return null;
    const [dateKey, raw] = upcoming[0];
    return {
      dateKey,
      entries: normalizePlannedEntries(raw),
    };
  }, [calendar]);

  const matchGameInTitle = (gameName?: string, streamTitle?: string): GameItem | undefined => {
    if (!streamTitle) return undefined;
    if (gameName && gameName.toLowerCase() !== 'just chatting') return undefined;
    const lowerTitle = streamTitle.toLowerCase();
    const normTitle = normalizeForMatch(streamTitle);
    return games.find((g) => {
      const gLower = g.name.toLowerCase();
      const gNorm = normalizeForMatch(g.name);
      return lowerTitle.includes(gLower) || (gNorm.length > 0 && normTitle.includes(gNorm));
    });
  };

  const findGameForPlan = (entry: PlannedStream): GameItem | undefined => {
    if (entry.id) {
      const byId = games.find((g) => String(g.id) === String(entry.id));
      if (byId) return byId;
    }
    const targetName = (entry.game || entry.name || entry.title || '').toLowerCase();
    if (!targetName) return undefined;
    return games.find((g) => g.name.toLowerCase() === targetName);
  };

  const previewUrl =
    liveState.status === 'live'
      ? 'https://static-cdn.jtvnw.net/previews-ttv/live_user_mastgor-640x360.jpg'
      : null;

  const isInitialEmptyLoading = loading && streams.length === 0 && games.length === 0;

  return (
    <div className="page-stack">
      <section className="hero-card">
        <div className="hero-body">
          <div className="hero-top">
            <span className={`live-pill ${liveState.status === 'live' ? 'is-live' : ''}`}>
              <span className="live-dot" />
              {liveState.status === 'live'
                ? `В эфире${liveState.uptimeText ? ` (${liveState.uptimeText})` : ''}`
                : liveState.status === 'loading'
                  ? 'Проверка эфира...'
                  : 'Сейчас офлайн'}
            </span>
          </div>

          <p className="hero-desc">
            Маст. Стримлю пиксели, рисую эмодзи. Люблю игры нулевых и пудинг
          </p>

          <div className="hero-actions">
            <a
              className="btn btn-twitch"
              href="https://www.twitch.tv/mastgor"
              target="_blank"
              rel="noopener noreferrer"
            >
              Twitch
            </a>
            <a
              className="btn btn-telegram"
              href="https://t.me/mastgor"
              target="_blank"
              rel="noopener noreferrer"
            >
              Telegram
            </a>
            <a
              className="btn btn-boosty"
              href="https://boosty.to/mastgor"
              target="_blank"
              rel="noopener noreferrer"
            >
              Boosty
            </a>
            <a
              className="btn btn-primary"
              href="https://www.donationalerts.com/r/mastgor"
              target="_blank"
              rel="noopener noreferrer"
            >
              DonationAlerts
            </a>
          </div>
        </div>

        {previewUrl && !previewError ? (
          <a
            className="hero-preview-wrap"
            href="https://www.twitch.tv/mastgor"
            target="_blank"
            rel="noopener noreferrer"
          >
            <img
              src={previewUrl}
              alt="Превью стрима MASTgor"
              className="hero-preview-img"
              onError={() => setPreviewError(true)}
            />
            <span className="hero-preview-badge">LIVE</span>
          </a>
        ) : (
          <SnakeWidget />
        )}
      </section>

      {isInitialEmptyLoading ? (
        <PixelLoader label="Загрузка данных..." />
      ) : (
        <>
          <div className="home-top-row">
            <section className="panel home-panel home-panel-past">
              <div className="panel-header">
                <h2 className="panel-title home-title-accent home-accent-past">Прошлый стрим</h2>
                {latestStream && (
                  <span className="home-date-pill">{formatDateRu(toDateKey(latestStream.start))}</span>
                )}
              </div>
              {latestStream ? (() => {
                const parsed = parseStreamTitle(latestStream.title);
                const streamDateKey = toDateKey(latestStream.start);
                const matchedShow = matchGameInTitle(latestStream.game, latestStream.title);
                const matchedGame =
                  matchedShow ||
                  games.find((g) => g.name.toLowerCase() === latestStream.game.toLowerCase());
                const cover = matchedShow?.image || latestStream.image || matchedGame?.image;
                const isShow =
                  matchedShow?.source === 'kinopoisk' ||
                  matchedGame?.source === 'kinopoisk' ||
                  latestStream.game.toLowerCase() === 'just chatting';
                const displayCategory = matchedShow
                  ? `${latestStream.game} • ${matchedShow.name}`
                  : latestStream.game;

                return (
                  <article
                    className="mini-card home-stretch-card is-clickable"
                    role="button"
                    tabIndex={0}
                    onClick={() => onOpenDate?.(streamDateKey)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpenDate?.(streamDateKey);
                      }
                    }}
                  >
                    {cover && (
                      <img
                        src={cover}
                        alt={displayCategory}
                        className="mini-cover"
                        loading="lazy"
                      />
                    )}
                    <div className="mini-content">
                      <div className="mini-head">
                        <span className="mini-title">{displayCategory}</span>
                        <span className={`badge ${isShow ? 'badge-show' : 'badge-game'}`}>
                          {isShow ? 'Просмотр' : 'Игра'}
                        </span>
                      </div>
                      {parsed.tags.length > 0 && (
                        <div className="stream-tags">
                          {parsed.tags.map((tag, idx) => (
                            <span key={`${tag}-${idx}`} className="tag-badge">
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="last-stream-title">{parsed.cleanTitle}</div>
                      <div className="mini-meta">
                        <span>{formatDateTimeRu(latestStream.start)}</span>
                        <span>Длительность: {formatDuration(latestStream.start, latestStream.end)}</span>
                      </div>
                    </div>
                  </article>
                );
              })() : (
                <p className="muted">История стримов пока пуста.</p>
              )}
            </section>

            <section className="panel home-panel home-panel-next">
              <div className="panel-header">
                <h2 className="panel-title home-title-accent home-accent-next">Ближайший стрим</h2>
                {nearestPlannedDay && (
                  <span className="home-date-pill is-next">
                    {formatDateRu(nearestPlannedDay.dateKey)}
                  </span>
                )}
              </div>

              {!nearestPlannedDay ? (
                <div className="mini-card home-stretch-card home-empty-card">
                  <p className="muted">
                    На ближайшие дни расписание пока не задано — список планов есть во вкладке «Игры и просмотр».
                  </p>
                </div>
              ) : nearestPlannedDay.entries.length === 1 ? (() => {
                const entry = nearestPlannedDay.entries[0];
                const matchedGame = findGameForPlan(entry);
                const cover = entry.image || matchedGame?.image;
                const source = entry.source || matchedGame?.source || 'twitch';
                const isShow = source === 'kinopoisk';
                return (
                  <article
                    className="mini-card home-stretch-card is-clickable"
                    role="button"
                    tabIndex={0}
                    onClick={() => onOpenDate?.(nearestPlannedDay.dateKey)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpenDate?.(nearestPlannedDay.dateKey);
                      }
                    }}
                  >
                    {cover && (
                      <img
                        src={cover}
                        alt={entry.title || ''}
                        className="mini-cover"
                        loading="lazy"
                      />
                    )}
                    <div className="mini-content">
                      <div className="mini-head">
                        <span className="mini-title">{entry.title}</span>
                        <span className={`badge ${isShow ? 'badge-show' : 'badge-game'}`}>
                          {isShow ? 'Просмотр' : 'Игра'}
                        </span>
                      </div>
                      {entry.note && <div className="checkpoint-box">{entry.note}</div>}
                      <div className="mini-meta">
                        <span className="next-stream-note">
                          Дата: <strong>{formatDateRu(nearestPlannedDay.dateKey)}</strong>
                        </span>
                        {entry.time && <span>Время: {entry.time}</span>}
                      </div>
                    </div>
                  </article>
                );
              })() : (
                <article
                  className="mini-card home-stretch-card upcoming-day-card is-clickable"
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpenDate?.(nearestPlannedDay.dateKey)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenDate?.(nearestPlannedDay.dateKey);
                    }
                  }}
                >
                  {nearestPlannedDay.entries.map((entry, idx) => {
                    const matchedGame = findGameForPlan(entry);
                    const cover = entry.image || matchedGame?.image;
                    const source = entry.source || matchedGame?.source || 'twitch';
                    const isShow = source === 'kinopoisk';
                    return (
                      <div key={`${nearestPlannedDay.dateKey}-${idx}`} className="upcoming-day-row">
                        {cover && (
                          <img
                            src={cover}
                            alt={entry.title || ''}
                            className="upcoming-day-cover"
                            loading="lazy"
                          />
                        )}
                        <div className="upcoming-day-info">
                          <div className="mini-head">
                            <span className="mini-title">{entry.title}</span>
                            <span className={`badge ${isShow ? 'badge-show' : 'badge-game'}`}>
                              {isShow ? 'Просмотр' : 'Игра'}
                            </span>
                          </div>
                          {(entry.time || entry.note) && (
                            <div className="upcoming-day-sub">
                              {entry.time && <span className="next-stream-note">{entry.time}</span>}
                              {entry.note && <span className="upcoming-day-note">{entry.note}</span>}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </article>
              )}
            </section>
          </div>

          <section className="panel home-panel-active">
            <div className="panel-header">
              <h2 className="panel-title home-title-accent home-accent-active">
                Сейчас проходим и смотрим
              </h2>
              {inProgress.length > 0 && (
                <span className="home-date-pill">{inProgress.length}</span>
              )}
            </div>
            {inProgress.length === 0 ? (
              <p className="muted">Пока нет активных игр или позиций для просмотра.</p>
            ) : (
              <div className="home-inprogress-grid">
                {inProgress.map((item) => {
                  const nextDate = findNextStreamDate(item, calendar);
                  return (
                    <article
                      key={item.id}
                      className="mini-card is-clickable"
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedGame(item)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedGame(item);
                        }
                      }}
                    >
                      <img src={item.image} alt={item.name} className="mini-cover" loading="lazy" />
                      <div className="mini-content">
                        <div className="mini-head">
                          <span className="mini-title">
                            {item.name}
                            {item.year ?? ''}
                          </span>
                          <span
                            className={`badge ${item.source === 'twitch' ? 'badge-game' : 'badge-show'}`}
                          >
                            {item.source === 'twitch' ? 'Игра' : 'Просмотр'}
                          </span>
                        </div>

                        {item.checkpoint && (
                          <div className="checkpoint-box">
                            <span className="checkpoint-label">Остановились:</span> {item.checkpoint}
                          </div>
                        )}

                        <div className="mini-meta">
                          {nextDate ? (
                            <span className="next-stream-note">
                              Скоро новый стрим: <strong>{formatDateRu(nextDate)}</strong>
                            </span>
                          ) : (
                            item.lastStreamDate && (
                              <span>Последний стрим: {formatDateRu(item.lastStreamDate)}</span>
                            )
                          )}
                          <div className="mini-links" onClick={(e) => e.stopPropagation()}>
                            {item.vodUrl && (
                              <a href={item.vodUrl} target="_blank" rel="noopener noreferrer">
                                VOD
                              </a>
                            )}
                            {item.boostyUrl && (
                              <a href={item.boostyUrl} target="_blank" rel="noopener noreferrer">
                                Boosty
                              </a>
                            )}
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {(faq.length > 0 || isAdmin) && (
        <>
          <div className="retro-divider" aria-hidden="true">
            {Array.from({ length: 24 }, (_, idx) => {
              const cls =
                idx < 8 ? 'retro-cell on' : idx === 8 ? 'retro-cell on tip' : 'retro-cell';
              return <span key={idx} className={cls} />;
            })}
          </div>
          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">Мини-FAQ</h2>
              {isAdmin && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => setEditingFaq({ item: null, idx: -1, isNew: true })}
                >
                  + Добавить
                </button>
              )}
            </div>
            <div className="faq-grid">
              {faq.map((item, idx) => (
                <article key={idx} className="faq-card">
                  <div className="admin-faq-head">
                    <h3 className="faq-q">{item.q}</h3>
                    {isAdmin && (
                      <button
                        type="button"
                        className="btn btn-sm admin-edit-btn"
                        title="Редактировать"
                        onClick={() => setEditingFaq({ item, idx, isNew: false })}
                      >
                        ✎
                      </button>
                    )}
                  </div>
                  <p className="faq-a">{item.a}</p>
                </article>
              ))}
            </div>
          </section>
        </>
      )}

      {selectedGame && (
        <GameDetailsModal
          game={selectedGame}
          streams={streams}
          calendar={calendar}
          onClose={() => setSelectedGame(null)}
        />
      )}

      {isAdmin && editingFaq && (
        <FaqEditorModal
          item={editingFaq.item}
          isNew={editingFaq.isNew}
          onClose={() => setEditingFaq(null)}
          onSave={(saved) => {
            if (!onSaveFaq) return;
            const next = editingFaq.isNew
              ? [...faq, saved]
              : faq.map((f, i) => (i === editingFaq.idx ? saved : f));
            onSaveFaq(next);
            setEditingFaq(null);
          }}
          onDelete={
            !editingFaq.isNew
              ? () => {
                  if (!onSaveFaq) return;
                  onSaveFaq(faq.filter((_, i) => i !== editingFaq.idx));
                  setEditingFaq(null);
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
