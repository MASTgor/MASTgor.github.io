import { useMemo, useState } from 'react';
import type { SuggestionItem } from '../types';
import { type SuggestionDraft, SuggestionEditorModal } from './AdminModals';

interface SuggestionsTabProps {
  suggestions: SuggestionItem[];
  isAdmin?: boolean;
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

const TWITCH_EXTENSION_URL = 'https://www.twitch.tv/mastgor/about';

export function SuggestionsTab({
  suggestions,
  isAdmin = false,
  onAddSuggestion,
  onAcceptSuggestion,
  onDeleteSuggestion,
  onVoteSuggestion,
}: SuggestionsTabProps) {
  const [showAddModal, setShowAddModal] = useState(false);

  const sorted = useMemo(() => {
    return [...suggestions].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [suggestions]);

  return (
    <div className="page-stack">
      <div className="panel suggestions-banner">
        <div>
          <h2 className="section-title">Предложка игр и фильмов</h2>
          <p className="suggestions-hint">
            Предложка и голоса за категории работают в расширении Twitch
          </p>
        </div>
        <a
          href={TWITCH_EXTENSION_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-sm btn-primary"
        >
          Голосовать
        </a>
      </div>

      <div className="sub-tabs-bar">
        <div className="suggestions-count-label">
          Всего предложений: <strong>{sorted.length}</strong>
        </div>

        {isAdmin && (
          <div className="admin-toolbar-right">
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => setShowAddModal(true)}
            >
              + Добавить
            </button>
          </div>
        )}
      </div>

      {sorted.length === 0 ? (
        <div className="panel empty-state">
          Пока нет предложений. {isAdmin ? 'Нажмите «+ Добавить», чтобы создать тестовое.' : ''}
        </div>
      ) : (
        <div className="games-grid">
          {sorted.map((item) => {
            return (
              <article key={item.id} className="game-card">
                <div className="game-cover-wrap">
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
                    Предложил: <strong>{item.authorName}</strong>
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
                          disabled
                          className="btn btn-sm vote-btn is-locked"
                          title={`Против: ${item.dislikesCount} (голосование в расширении Twitch)`}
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
                          disabled
                          className="btn btn-sm vote-btn is-locked"
                          title={`За: ${item.likesCount} (голосование в расширении Twitch)`}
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
