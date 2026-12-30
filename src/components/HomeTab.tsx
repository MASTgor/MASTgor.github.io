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

const VISA_TONES = ['t-lagoon', 't-palm', 't-coral', 't-mango'] as const;

const EditGlyph = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5Z" />
  </svg>
);

const CompassGlyph = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <polygon points="10,10 16,8 14,14 8,16" fill="currentColor" stroke="none" />
  </svg>
);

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

  const isLive = liveState.status === 'live';
  const livePreviewUrl = 'https://static-cdn.jtvnw.net/previews-ttv/live_user_mastgor-640x360.jpg';
  const isInitialEmptyLoading = loading && streams.length === 0 && games.length === 0;

  return (
    <div className="page-stack">
      <div className="hero-ticket-wrap">
        <section className="hero-ticket" aria-label="MASTgor">
          <div className="hero-ticket-main">
            <header className="v3-card-head">
              <h1 className="v3-kicker">Остров Мастогория</h1>
            </header>

            <p className="hero-desc">
              Маст. Стримлю пиксели, рисую эмодзи. Люблю игры нулевых и пудинг
            </p>

            <div className="hero-actions">
              <a
                className="btn btn-lagoon"
                href="https://www.twitch.tv/mastgor"
                target="_blank"
                rel="noopener noreferrer"
              >
                Twitch
              </a>
              <a
                className="btn btn-tropic"
                href="https://t.me/mastgor"
                target="_blank"
                rel="noopener noreferrer"
              >
                Telegram
              </a>
              <a
                className="btn btn-coral"
                href="https://boosty.to/mastgor"
                target="_blank"
                rel="noopener noreferrer"
              >
                Boosty
              </a>
              <a
                className="btn btn-mango"
                href="https://www.donationalerts.com/r/mastgor"
                target="_blank"
                rel="noopener noreferrer"
              >
                Поддержать
              </a>
            </div>
          </div>

          <div className="hero-ticket-perf" aria-hidden="true" />

          <div className="hero-ticket-stub">
            <figure className="island-polaroid">
              <div className="island-viewport">
                {isLive && !previewError ? (
                  <img
                    src={livePreviewUrl}
                    alt="Превью прямого эфира MASTgor"
                    width={640}
                    height={360}
                    fetchPriority="high"
                    className="island-photo"
                    onError={() => setPreviewError(true)}
                  />
                ) : (
                  <img
                    src="/offline.jpeg"
                    alt="Стрим не в сети"
                    width={960}
                    height={540}
                    fetchPriority="high"
                    className="island-photo"
                  />
                )}
              </div>

              <figcaption className="island-polaroid-foot">
                <span className={`stream-status ${isLive ? 'is-online' : ''}`}>
                  <span className="stream-status-dot" aria-hidden="true" />
                  {isLive ? 'В сети' : 'Не в сети'}
                </span>

                {isLive && (
                  <a
                    className="btn btn-sm btn-coral"
                    href="https://www.twitch.tv/mastgor"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Смотреть
                  </a>
                )}
              </figcaption>
            </figure>
          </div>
        </section>
      </div>

      {isInitialEmptyLoading ? (
        <PixelLoader label="Загрузка данных..." />
      ) : (
        <>
          <div className="home-top-row">
            <section className="panel v3-card is-mango home-panel">
              <div className="panel-header">
                <h2 className="panel-title">Прошлый стрим</h2>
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
                  ? `${latestStream.game} · ${matchedShow.name}`
                  : latestStream.game;

                return (
                  <article className="mini-card home-stretch-card has-stretched-trigger">
                    {cover && (
                      <div className="mini-cover-frame">
                        <img
                          src={cover}
                          alt={displayCategory}
                          className="mini-cover"
                          loading="lazy"
                          decoding="async"
                        />
                      </div>
                    )}
                    <div className="mini-content">
                      <div className="mini-head">
                        <h3 className="mini-title">
                          <button
                            type="button"
                            className="card-stretch-trigger"
                            onClick={() => onOpenDate?.(streamDateKey)}
                          >
                            {displayCategory}
                          </button>
                        </h3>
                        <span className={`badge ${isShow ? 'badge-show' : 'badge-game'}`}>
                          {isShow ? 'Просмотр' : 'Игра'}
                        </span>
                      </div>

                      {parsed.tags.length > 0 && (
                        <div className="stream-tags">
                          {parsed.tags.map((tag, idx) => (
                            <span
                              key={`${tag}-${idx}`}
                              className={`visa-tag ${VISA_TONES[idx % VISA_TONES.length]}`}
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}

                      <p className="last-stream-title">{parsed.cleanTitle}</p>

                      <div className="mini-meta">
                        <span>{formatDateTimeRu(latestStream.start)}</span>
                        <span>Длительность: {formatDuration(latestStream.start, latestStream.end)}</span>
                      </div>
                    </div>
                  </article>
                );
              })() : (
                <div className="mini-card home-stretch-card home-empty-card">
                  <p className="muted">История стримов пока пуста.</p>
                </div>
              )}
            </section>

            <section className="panel v3-card is-palm home-panel">
              <div className="panel-header">
                <h2 className="panel-title">Ближайший стрим</h2>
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
                  <article className="mini-card home-stretch-card has-stretched-trigger">
                    {cover && (
                      <div className="mini-cover-frame">
                        <img
                          src={cover}
                          alt={entry.title || ''}
                          className="mini-cover"
                          loading="lazy"
                          decoding="async"
                        />
                      </div>
                    )}
                    <div className="mini-content">
                      <div className="mini-head">
                        <h3 className="mini-title">
                          <button
                            type="button"
                            className="card-stretch-trigger"
                            onClick={() => onOpenDate?.(nearestPlannedDay.dateKey)}
                          >
                            {entry.title}
                          </button>
                        </h3>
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
                <div
                  className={`upcoming-tiles-grid ${
                    nearestPlannedDay.entries.length >= 3 ? 'is-three' : 'is-two'
                  }`}
                >
                  {nearestPlannedDay.entries.map((entry, idx) => {
                    const matchedGame = findGameForPlan(entry);
                    const cover = entry.image || matchedGame?.image;
                    const source = entry.source || matchedGame?.source || 'twitch';
                    const isShow = source === 'kinopoisk';
                    return (
                      <article
                        key={`${nearestPlannedDay.dateKey}-${idx}`}
                        className="upcoming-tile has-stretched-trigger"
                      >
                        {cover ? (
                          <div className="upcoming-tile-cover-frame">
                            <img
                              src={cover}
                              alt={entry.title || ''}
                              className="upcoming-tile-cover"
                              loading="lazy"
                              decoding="async"
                            />
                          </div>
                        ) : (
                          <div className="upcoming-tile-cover upcoming-tile-cover-empty">?</div>
                        )}
                        <span className={`badge ${isShow ? 'badge-show' : 'badge-game'}`}>
                          {isShow ? 'Просмотр' : 'Игра'}
                        </span>
                        <h3 className="upcoming-tile-title">
                          <button
                            type="button"
                            className="card-stretch-trigger"
                            onClick={() => onOpenDate?.(nearestPlannedDay.dateKey)}
                          >
                            {entry.title}
                          </button>
                        </h3>
                        <div className="upcoming-tile-time">
                          {formatDateRu(nearestPlannedDay.dateKey)}
                          {entry.time ? ` · ${entry.time}` : ''}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          <section className="panel v3-card is-lagoon">
            <div className="panel-header">
              <h2 className="panel-title">Сейчас проходим и смотрим</h2>
            </div>

            {inProgress.length === 0 ? (
              <p className="muted">Пока нет активных игр или позиций для просмотра.</p>
            ) : (
              <div className="home-inprogress-grid">
                {inProgress.map((item) => {
                  const nextDate = findNextStreamDate(item, calendar);
                  return (
                    <article key={item.id} className="mini-card has-stretched-trigger">
                      <div className="mini-cover-frame">
                        <img
                          src={item.image}
                          alt={item.name}
                          className="mini-cover"
                          loading="lazy"
                          decoding="async"
                        />
                      </div>
                      <div className="mini-content">
                        <div className="mini-head">
                          <h3 className="mini-title">
                            <button
                              type="button"
                              className="card-stretch-trigger"
                              onClick={() => setSelectedGame(item)}
                            >
                              {item.name}
                              {item.year ?? ''}
                            </button>
                          </h3>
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
                              Скоро стрим: <strong>{formatDateRu(nextDate)}</strong>
                            </span>
                          ) : (
                            item.lastStreamDate && (
                              <span>Последний стрим: {formatDateRu(item.lastStreamDate)}</span>
                            )
                          )}
                          {(item.vodUrl || item.boostyUrl) && (
                            <div className="mini-links">
                              {item.vodUrl && (
                                <a href={item.vodUrl} target="_blank" rel="noopener noreferrer">
                                  Запись
                                </a>
                              )}
                              {item.boostyUrl && (
                                <a href={item.boostyUrl} target="_blank" rel="noopener noreferrer">
                                  Boosty
                                </a>
                              )}
                            </div>
                          )}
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
          <div className="island-divider" aria-hidden="true">
            <span className="island-divider-line" />
            <span className="island-divider-mark">
              <CompassGlyph />
            </span>
            <span className="island-divider-line" />
          </div>

          <section className="panel v3-card is-tropic">
            <div className="panel-header">
              <h2 className="panel-title">Частые вопросы</h2>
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
                        aria-label={`Редактировать вопрос: ${item.q}`}
                        onClick={() => setEditingFaq({ item, idx, isNew: false })}
                      >
                        <EditGlyph />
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
