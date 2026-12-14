import { useEffect, useMemo, useRef, useState } from 'react';
import { type SearchPickItem, searchCategories } from '../lib/search';
import type { ViewerSuggestionInput } from '../lib/supabase';
import type { GameSource, SuggestionItem, TwitchAuthUser } from '../types';
import { type SuggestionDraft, SuggestionEditorModal } from './AdminModals';
import { PixelLoader } from './PixelLoader';

type CategoryFilter = 'all' | 'twitch' | 'kinopoisk';

interface SuggestionsTabProps {
  suggestions: SuggestionItem[];
  loading?: boolean;
  isAdmin?: boolean;
  twitchUser: TwitchAuthUser | null;
  authLoading?: boolean;
  myVotes: Record<number, -1 | 1>;
  onTwitchLogin: () => Promise<void>;
  onTwitchLogout: () => Promise<void>;
  onSubmitMySuggestion: (input: ViewerSuggestionInput) => Promise<void>;
  onDeleteMySuggestion: () => Promise<void>;
  onVoteMySuggestion: (suggestionId: number, vote: -1 | 0 | 1) => Promise<void>;
  onAddSuggestion?: (draft: SuggestionDraft) => Promise<void>;
  onAcceptSuggestion?: (id: number) => Promise<void>;
  onDeleteSuggestion?: (id: number) => Promise<void>;
  onVoteSuggestion?: (suggestionId: number, vote: -1 | 0 | 1) => Promise<void>;
}

const ArrowUpIcon = () => (
  <svg
    className="vote-arrow-icon vote-arrow-up"
    width="14"
    height="14"
    viewBox="0 0 14 14"
    aria-hidden="true"
  >
    <path d="M7 1L13.5 12.5H0.5L7 1Z" fill="currentColor" />
  </svg>
);

const ArrowDownIcon = () => (
  <svg
    className="vote-arrow-icon vote-arrow-down"
    width="14"
    height="14"
    viewBox="0 0 14 14"
    aria-hidden="true"
  >
    <path d="M7 13L0.5 1.5H13.5L7 13Z" fill="currentColor" />
  </svg>
);

const TwitchIcon = () => (
  <svg
    className="twitch-btn-icon"
    width="15"
    height="15"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <path d="M4.265 3 3 6.236v13.223h4.502V22l2.531-2.541h3.937L21 12.429V3H4.265zm15.047 8.587-2.812 2.813h-4.5l-2.391 2.39v-2.39H5.813V4.688h13.499v6.899zM15.938 7.5h1.687v4.781h-1.687V7.5zm-4.5 0h1.687v4.781h-1.687V7.5z" />
  </svg>
);

export function SuggestionsTab({
  suggestions,
  loading = false,
  isAdmin = false,
  twitchUser,
  authLoading = false,
  myVotes,
  onTwitchLogin,
  onTwitchLogout,
  onSubmitMySuggestion,
  onDeleteMySuggestion,
  onVoteMySuggestion,
  onAddSuggestion,
  onAcceptSuggestion,
  onDeleteSuggestion,
  onVoteSuggestion,
}: SuggestionsTabProps) {
  const [showAddModal, setShowAddModal] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');

  const [formOpen, setFormOpen] = useState(false);
  const [source, setSource] = useState<GameSource>('twitch');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchPickItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [picked, setPicked] = useState<SearchPickItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [votingId, setVotingId] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const closeFormModal = () => {
    if (submitting) return;
    setFormOpen(false);
    setFormError(null);
  };

  useEffect(() => {
    if (!formOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        setFormOpen(false);
        setFormError(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [formOpen, submitting]);

  const sorted = useMemo(() => {
    return [...suggestions].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [suggestions]);

  const filterCounts = useMemo(() => {
    let games = 0;
    let movies = 0;
    for (const item of sorted) {
      if (item.source === 'kinopoisk') movies += 1;
      else games += 1;
    }
    return { all: sorted.length, twitch: games, kinopoisk: movies };
  }, [sorted]);

  const filtered = useMemo(() => {
    if (categoryFilter === 'all') return sorted;
    if (categoryFilter === 'kinopoisk') {
      return sorted.filter((item) => item.source === 'kinopoisk');
    }
    return sorted.filter((item) => item.source !== 'kinopoisk');
  }, [sorted, categoryFilter]);

  const isOwnSuggestion = (item: SuggestionItem) =>
    Boolean(
      twitchUser && (item.authorId === twitchUser.id || item.authorId === twitchUser.authUid),
    );

  const mySuggestion = useMemo(() => {
    if (!twitchUser) return null;
    return (
      suggestions.find(
        (item) => item.authorId === twitchUser.id || item.authorId === twitchUser.authUid,
      ) || null
    );
  }, [suggestions, twitchUser]);

  useEffect(() => {
    if (!formOpen || picked || !twitchUser) {
      setResults([]);
      setSearching(false);
      return;
    }

    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }

    const timer = window.setTimeout(async () => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setSearching(true);
      try {
        const items = await searchCategories(source, trimmed, ctrl.signal);
        if (!ctrl.signal.aborted) {
          setResults(items);
        }
      } catch {
        if (!ctrl.signal.aborted) {
          setResults([]);
        }
      } finally {
        if (!ctrl.signal.aborted) {
          setSearching(false);
        }
      }
    }, 280);

    return () => {
      window.clearTimeout(timer);
    };
  }, [query, source, formOpen, picked, twitchUser]);

  const handleSourceSwitch = (next: GameSource) => {
    if (next === source) return;
    setSource(next);
    setPicked(null);
    setResults([]);
    setFormError(null);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!picked || submitting) return;

    setSubmitting(true);
    setFormError(null);
    try {
      await onSubmitMySuggestion({
        title: `${picked.name}${picked.year || ''}`,
        source: picked.source,
        externalId: picked.id,
        image: picked.image,
      });
      setPicked(null);
      setQuery('');
      setResults([]);
      setFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Не удалось отправить');
    } finally {
      setSubmitting(false);
    }
  };

  const handleViewerVoteClick = async (suggestionId: number, direction: -1 | 1) => {
    if (votingId === suggestionId) return;
    if (!twitchUser) {
      await onVoteMySuggestion(suggestionId, direction);
      return;
    }
    const currentVote = myVotes[suggestionId] || 0;
    const nextVote: -1 | 0 | 1 = currentVote === direction ? 0 : direction;
    setVotingId(suggestionId);
    try {
      await onVoteMySuggestion(suggestionId, nextVote);
    } finally {
      setVotingId(null);
    }
  };

  return (
    <div className="page-stack">
      <div className="panel suggestions-banner">
        <div className="suggestions-banner-left">
          <h2 className="section-title">Предложка игр и фильмов</h2>
          {twitchUser ? (
            mySuggestion ? (
              <p className="suggestions-hint suggestions-hint-active">
                Ваше предложение: <strong>«{mySuggestion.title}»</strong> — новое заменит его.
              </p>
            ) : (
              <p className="suggestions-hint">
                Вы можете предложить 1 игру или фильм на аккаунт Twitch.
              </p>
            )
          ) : (
            <p className="suggestions-hint">
              Войдите через Twitch, чтобы предложить свою игру или фильм и голосовать за чужие.
            </p>
          )}

          {twitchUser && (
            <div className="suggestions-primary-actions">
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => {
                  setFormError(null);
                  setFormOpen(true);
                }}
              >
                {mySuggestion ? 'Заменить своё' : '+ Предложить'}
              </button>
              {mySuggestion && (
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={onDeleteMySuggestion}
                >
                  Удалить своё
                </button>
              )}
            </div>
          )}
        </div>

        <div className="suggestions-auth-controls">
          {authLoading ? (
            <span className="suggestions-auth-loading">Проверка входа...</span>
          ) : twitchUser ? (
            <>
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
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setFormOpen(false);
                  void onTwitchLogout();
                }}
              >
                Выйти
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-sm btn-twitch"
              onClick={onTwitchLogin}
            >
              <TwitchIcon />
              <span>Войти через Twitch</span>
            </button>
          )}
        </div>
      </div>

      {formOpen && twitchUser && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={closeFormModal}
        >
          <section
            className="panel suggestion-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="suggestion-modal-head">
              <h3 className="panel-title">
                {mySuggestion ? 'Заменить предложение' : 'Предложить игру или фильм'}
              </h3>
              <button
                type="button"
                className="btn btn-sm"
                onClick={closeFormModal}
                disabled={submitting}
                aria-label="Закрыть"
              >
                ✕
              </button>
            </div>

            {mySuggestion && (
              <div className="suggestion-replace-warn">
                Старое предложение («{mySuggestion.title}») заменится новым
              </div>
            )}

            <form className="suggestion-form" onSubmit={(e) => void handleFormSubmit(e)}>
              <div className="sug-source-switch">
                <button
                  type="button"
                  className={`btn btn-sm ${source === 'twitch' ? 'btn-primary' : ''}`}
                  onClick={() => handleSourceSwitch('twitch')}
                >
                  Игра
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${source === 'kinopoisk' ? 'btn-primary' : ''}`}
                  onClick={() => handleSourceSwitch('kinopoisk')}
                >
                  Фильм
                </button>
              </div>

              {picked ? (
                <div className="sug-selected-preview">
                  {picked.image && (
                    <img src={picked.image} alt={picked.name} className="sug-selected-cover" />
                  )}
                  <div className="sug-selected-info">
                    <div className="sug-selected-title">
                      {picked.name}
                      {picked.year}
                    </div>
                    <div className="sug-selected-meta">
                      {picked.source === 'twitch' ? 'Игра (Twitch)' : 'Фильм / шоу'}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    title="Выбрать другое"
                    onClick={() => {
                      setPicked(null);
                      setFormError(null);
                    }}
                  >
                    ✕
                  </button>
                </div>
              ) : (
                <div className="sug-search-wrap">
                  <input
                    type="text"
                    className="sug-input"
                    placeholder={
                      source === 'twitch'
                        ? 'Введи название игры (от 2 букв)...'
                        : 'Введи название фильма или шоу...'
                    }
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    autoFocus
                  />

                  {searching && <div className="sug-search-hint">Поиск...</div>}

                  {!searching && query.trim().length >= 2 && results.length === 0 && (
                    <div className="sug-search-hint">Ничего не найдено</div>
                  )}

                  {results.length > 0 && (
                    <div className="sug-dropdown">
                      {results.map((item) => (
                        <button
                          key={`${item.source}-${item.id}`}
                          type="button"
                          className="sug-dropdown-item"
                          onClick={() => {
                            setPicked(item);
                            setResults([]);
                            setFormError(null);
                          }}
                        >
                          {item.image && (
                            <img src={item.image} alt="" className="sug-dropdown-img" />
                          )}
                          <span className="sug-dropdown-text">
                            {item.name}
                            {item.year}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {formError && <div className="suggestion-form-error">{formError}</div>}

              <div className="sug-form-actions">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={closeFormModal}
                  disabled={submitting}
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="btn btn-sm btn-primary"
                  disabled={!picked || submitting}
                >
                  {submitting ? 'Отправка...' : 'Отправить'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      <div className="sub-tabs-bar">
        <div className="nav-tabs sub-tabs" role="tablist" aria-label="Категория предложений">
          <button
            type="button"
            role="tab"
            aria-selected={categoryFilter === 'all'}
            className={`nav-tab ${categoryFilter === 'all' ? 'is-active' : ''}`}
            onClick={() => setCategoryFilter('all')}
          >
            Все ({filterCounts.all})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={categoryFilter === 'twitch'}
            className={`nav-tab ${categoryFilter === 'twitch' ? 'is-active' : ''}`}
            onClick={() => setCategoryFilter('twitch')}
          >
            Игры ({filterCounts.twitch})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={categoryFilter === 'kinopoisk'}
            className={`nav-tab ${categoryFilter === 'kinopoisk' ? 'is-active' : ''}`}
            onClick={() => setCategoryFilter('kinopoisk')}
          >
            Фильмы ({filterCounts.kinopoisk})
          </button>
        </div>

        {isAdmin && (
          <div className="admin-toolbar-right">
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => setShowAddModal(true)}
            >
              + Добавить (админ)
            </button>
          </div>
        )}
      </div>

      {loading && suggestions.length === 0 ? (
        <PixelLoader label="Загрузка предложки..." />
      ) : filtered.length === 0 ? (
        <div className="panel empty-state">
          {sorted.length === 0 ? (
            <>
              Пока нет предложений.{' '}
              {twitchUser
                ? 'Нажмите «+ Предложить», чтобы добавить первое!'
                : 'Войдите через Twitch, чтобы предложить первую игру или фильм.'}
            </>
          ) : (
            'В этой категории пока нет предложений.'
          )}
        </div>
      ) : (
        <div className="games-grid">
          {filtered.map((item) => {
            const isMine = isOwnSuggestion(item);
            const myVote = myVotes[item.id] || 0;
            const isBusy = votingId === item.id;

            return (
              <article
                key={item.id}
                className={`game-card ${isMine ? 'is-my-suggestion' : ''}`}
              >
                <div className="game-cover-wrap">
                  {isMine && <span className="suggestion-mine-ribbon">Ваше</span>}
                  {item.image ? (
                    <img src={item.image} alt={item.title} className="game-cover" loading="lazy" />
                  ) : (
                    <div className="suggestion-cover-empty">?</div>
                  )}
                </div>

                <div className="game-body">
                  <div className="game-title-row">
                    <h3>{item.title}</h3>
                    {item.source !== 'manual' && (
                      <span
                        className={`badge ${item.source === 'twitch' ? 'badge-game' : 'badge-show'}`}
                      >
                        {item.source === 'twitch' ? 'Игра' : 'Просмотр'}
                      </span>
                    )}
                  </div>

                  <div className="game-date">
                    Предложил <strong>{item.authorName}</strong>
                    {isMine && <span className="suggestion-mine-tag"> (вы)</span>}
                  </div>

                  {item.note && <p className="suggestion-note">{item.note}</p>}

                  <div className="suggestion-card-footer">
                    <div className="suggestion-vote-bar">
                      {isAdmin ? (
                        <button
                          type="button"
                          className="btn btn-sm vote-btn"
                          title={`Против: ${item.dislikesCount} (клик — тестовый голос вниз)`}
                          onClick={() => onVoteSuggestion?.(item.id, -1)}
                        >
                          <ArrowDownIcon />
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          className={`btn btn-sm vote-btn ${
                            !twitchUser ? 'is-locked' : ''
                          } ${myVote === -1 ? 'is-active-down' : ''}`}
                          title={
                            twitchUser
                              ? `Против: ${item.dislikesCount}${myVote === -1 ? ' (клик — снять голос)' : ''}`
                              : 'Войдите через Twitch, чтобы голосовать'
                          }
                          onClick={() => handleViewerVoteClick(item.id, -1)}
                        >
                          <ArrowDownIcon />
                        </button>
                      )}

                      <div
                        className="suggestion-score-slot"
                        title={`За: ${item.likesCount} · Против: ${item.dislikesCount}`}
                      >
                        <span
                          className={`suggestion-score ${
                            item.score > 0 ? 'is-positive' : item.score < 0 ? 'is-negative' : ''
                          }`}
                        >
                          {item.score > 0 ? `+${item.score}` : item.score}
                        </span>
                      </div>

                      {isAdmin ? (
                        <button
                          type="button"
                          className="btn btn-sm vote-btn"
                          title={`За: ${item.likesCount} (клик — тестовый голос вверх)`}
                          onClick={() => onVoteSuggestion?.(item.id, 1)}
                        >
                          <ArrowUpIcon />
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          className={`btn btn-sm vote-btn ${
                            !twitchUser ? 'is-locked' : ''
                          } ${myVote === 1 ? 'is-active-up' : ''}`}
                          title={
                            twitchUser
                              ? `За: ${item.likesCount}${myVote === 1 ? ' (клик — снять голос)' : ''}`
                              : 'Войдите через Twitch, чтобы голосовать'
                          }
                          onClick={() => handleViewerVoteClick(item.id, 1)}
                        >
                          <ArrowUpIcon />
                        </button>
                      )}
                    </div>

                    {isAdmin && (
                      <div className="suggestion-admin-actions">
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => onAcceptSuggestion?.(item.id)}
                        >
                          В планы
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={() => onDeleteSuggestion?.(item.id)}
                        >
                          Удалить
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {isAdmin && showAddModal && (
        <SuggestionEditorModal
          onClose={() => setShowAddModal(false)}
          onSave={async (draft) => {
            await onAddSuggestion?.(draft);
            setShowAddModal(false);
          }}
        />
      )}
    </div>
  );
}
