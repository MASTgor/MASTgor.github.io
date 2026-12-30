import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarTab } from './components/CalendarTab';
import { FishingTab } from './components/FishingTab';
import { GamesTab } from './components/GamesTab';
import { HomeTab } from './components/HomeTab';
import { SuggestionsTab } from './components/SuggestionsTab';
import { WaterBackdrop } from './components/WaterBackdrop';
import type { SuggestionDraft } from './components/AdminModals';
import type {
  CalendarData,
  FaqItem,
  StreamRecord,
  StreamsHistoryData,
  SuggestionItem,
  TabId,
  TwitchAuthUser,
  TwitchLiveState,
} from './types';
import {
  deleteMySuggestion,
  extractTwitchUser,
  fetchCalendarDataFromDb,
  fetchFaqFromDb,
  fetchMySuggestionVotes,
  fetchStreamsFromDb,
  fetchSuggestionsFromDb,
  signInWithTwitch,
  signOutTwitch,
  submitMySuggestion,
  supabase,
  voteMySuggestion,
  type ViewerSuggestionInput,
} from './lib/supabase';
import { fetchTwitchLiveStatus } from './utils/format';

const IS_ADMIN = import.meta.env.VITE_ADMIN === 'true';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'home', label: 'Главная' },
  { id: 'games', label: 'Игры и просмотр' },
  { id: 'suggestions', label: 'Предложка' },
  { id: 'calendar', label: 'Календарь и стримы' },
  { id: 'fishing', label: 'Рыбалка' },
];

function getTabFromHash(): TabId {
  const hash = window.location.hash.replace('#', '').trim();
  if (
    hash === 'games' ||
    hash === 'calendar' ||
    hash === 'suggestions' ||
    hash === 'fishing' ||
    hash === 'home'
  ) {
    return hash;
  }
  return 'home';
}

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>(getTabFromHash);
  const [focusDateKey, setFocusDateKey] = useState<string | null>(null);
  const [calendarData, setCalendarData] = useState<CalendarData>({ games: [], calendar: {} });
  const [streamsData, setStreamsData] = useState<StreamsHistoryData>({ streams: [] });
  const [faqList, setFaqList] = useState<FaqItem[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [liveState, setLiveState] = useState<TwitchLiveState>({ status: 'loading' });
  const [twitchUser, setTwitchUser] = useState<TwitchAuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [myVotes, setMyVotes] = useState<Record<number, -1 | 1>>({});
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);
  const realtimeTimerRef = useRef<number | null>(null);

  const showToast = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  const loadAllData = useCallback(() => {
    return Promise.allSettled([
      fetchCalendarDataFromDb().then((data) => setCalendarData(data)),
      fetchStreamsFromDb().then((data) => setStreamsData(data)),
      fetchFaqFromDb().then((data) => setFaqList(data)),
      fetchSuggestionsFromDb().then((data) => setSuggestions(data)),
    ]).finally(() => {
      setDataLoading(false);
    });
  }, []);

  useEffect(() => {
    void loadAllData();
    fetchTwitchLiveStatus('mastgor').then(setLiveState);
  }, [loadAllData]);

  // Live-обновление предложки и голосов через Supabase Realtime
  useEffect(() => {
    const scheduleRefresh = () => {
      if (realtimeTimerRef.current !== null) {
        window.clearTimeout(realtimeTimerRef.current);
      }
      realtimeTimerRef.current = window.setTimeout(() => {
        realtimeTimerRef.current = null;
        fetchSuggestionsFromDb()
          .then((data) => setSuggestions(data))
          .catch(() => {});
        if (twitchUser) {
          fetchMySuggestionVotes([twitchUser.id, twitchUser.authUid])
            .then((votes) => setMyVotes(votes))
            .catch(() => {});
        }
      }, 250);
    };

    const channel = supabase
      .channel('suggestions-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'suggestions' },
        scheduleRefresh,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'suggestion_votes' },
        scheduleRefresh,
      )
      .subscribe();

    return () => {
      if (realtimeTimerRef.current !== null) {
        window.clearTimeout(realtimeTimerRef.current);
        realtimeTimerRef.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [twitchUser]);

  useEffect(() => {
    let active = true;

    const syncPostAuthTab = () => {
      try {
        const target = window.sessionStorage.getItem('mastgor_post_auth_tab');
        if (target === 'suggestions' || target === 'fishing') {
          window.sessionStorage.removeItem('mastgor_post_auth_tab');
          setActiveTab(target);
          if (window.location.search.includes('code=')) {
            window.history.replaceState(null, '', `${window.location.pathname}#${target}`);
          } else if (window.location.hash !== `#${target}`) {
            window.location.hash = target;
          }
        }
      } catch {
        // ignore storage errors
      }
    };

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        const user = extractTwitchUser(data.session?.user);
        setTwitchUser(user);
        setAuthLoading(false);
        if (user) {
          syncPostAuthTab();
        }
      })
      .catch(() => {
        if (active) setAuthLoading(false);
      });

    const { data: authSub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      const user = extractTwitchUser(session?.user);
      setTwitchUser(user);
      setAuthLoading(false);
      if (user) {
        syncPostAuthTab();
      }
    });

    return () => {
      active = false;
      authSub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!twitchUser) {
      setMyVotes({});
      return;
    }
    let active = true;
    fetchMySuggestionVotes([twitchUser.id, twitchUser.authUid])
      .then((votes) => {
        if (active) setMyVotes(votes);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [twitchUser]);

  useEffect(() => {
    const onHashChange = () => setActiveTab(getTabFromHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const saveKind = async (kind: 'calendar' | 'streams' | 'faq', payload: unknown, msg: string) => {
    const res = await fetch(`/api/save/${kind}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      showToast('Ошибка сохранения', true);
      return false;
    }
    showToast(msg);
    return true;
  };

  const handleSaveCalendar = async (next: CalendarData) => {
    setCalendarData(next);
    await saveKind('calendar', next, 'Игры сохранены');
  };

  const handleSaveStreams = async (nextStreams: StreamRecord[]) => {
    const next = { streams: nextStreams };
    setStreamsData(next);
    await saveKind('streams', next, 'Стримы сохранены');
  };

  const handleSaveFaq = async (nextFaq: FaqItem[]) => {
    setFaqList(nextFaq);
    await saveKind('faq', { faq: nextFaq }, 'Вопросы сохранены');
  };

  const refreshSuggestions = async () => {
    const data = await fetchSuggestionsFromDb();
    setSuggestions(data);
  };

  const handleAddSuggestion = async (draft: SuggestionDraft) => {
    const res = await fetch('/api/suggestions/add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(draft),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      showToast(err.error || 'Ошибка добавления', true);
      return;
    }
    await refreshSuggestions();
    showToast('Предложение добавлено в БД');
  };

  const handleAcceptSuggestion = async (id: number) => {
    const res = await fetch('/api/suggestions/accept', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      showToast(err.error || 'Ошибка переноса в планы', true);
      return;
    }
    const [nextSug, nextCal] = await Promise.all([
      fetchSuggestionsFromDb(),
      fetchCalendarDataFromDb(),
    ]);
    setSuggestions(nextSug);
    setCalendarData(nextCal);
    showToast('Перенесено в «Игры и просмотр» (Запланировано)');
  };

  const handleDeleteSuggestion = async (id: number) => {
    const res = await fetch('/api/suggestions/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    if (!res.ok) {
      showToast('Ошибка удаления', true);
      return;
    }
    await refreshSuggestions();
    showToast('Предложение удалено');
  };

  const handleVoteSuggestion = async (suggestionId: number, vote: -1 | 0 | 1) => {
    const res = await fetch('/api/suggestions/vote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        suggestionId,
        voterId: `admin_tester_${Date.now()}`,
        vote,
      }),
    });
    if (!res.ok) {
      showToast('Ошибка голосования', true);
      return;
    }
    await refreshSuggestions();
  };

  const handleTwitchLogin = async (returnTab: TabId = 'suggestions') => {
    try {
      await signInWithTwitch(returnTab);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка входа через Twitch', true);
    }
  };

  const handleTwitchLogout = async () => {
    try {
      await signOutTwitch();
      setMyVotes({});
      showToast('Вы вышли из аккаунта Twitch');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка выхода', true);
    }
  };

  const handleViewerSubmitSuggestion = async (input: ViewerSuggestionInput) => {
    try {
      await submitMySuggestion(input);
      await refreshSuggestions();
      showToast('Предложение сохранено');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Не удалось отправить предложение', true);
      throw err;
    }
  };

  const handleViewerDeleteSuggestion = async () => {
    try {
      await deleteMySuggestion();
      await refreshSuggestions();
      showToast('Ваше предложение удалено');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Не удалось удалить предложение', true);
    }
  };

  const handleViewerVoteSuggestion = async (suggestionId: number, vote: -1 | 0 | 1) => {
    if (!twitchUser) {
      showToast('Войдите через Twitch, чтобы голосовать', true);
      return;
    }
    try {
      const result = await voteMySuggestion(suggestionId, vote);
      if (result) {
        setSuggestions((prev) =>
          prev.map((item) =>
            item.id === suggestionId
              ? {
                  ...item,
                  likesCount: result.likesCount,
                  dislikesCount: result.dislikesCount,
                  score: result.score,
                }
              : item,
          ),
        );
        setMyVotes((prev) => {
          const next = { ...prev };
          if (result.myVote === 0) {
            delete next[suggestionId];
          } else {
            next[suggestionId] = result.myVote;
          }
          return next;
        });
      } else {
        await refreshSuggestions();
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка голосования', true);
    }
  };

  const handleSync = async () => {
    showToast('Синхронизация...');
    const res = await fetch('/api/sync', { method: 'POST' });
    if (!res.ok) {
      showToast('Ошибка синхронизации', true);
      return;
    }
    loadAllData();
    showToast('Данные синхронизированы');
  };

  const handlePublish = async () => {
    showToast('Публикация на GitHub...');
    const res = await fetch('/api/publish', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Ошибка пуша', true);
      return;
    }
    showToast(data.message || 'Опубликовано');
  };

  const navigate = (tab: TabId) => {
    setActiveTab(tab);
    if (window.location.hash !== `#${tab}`) {
      window.location.hash = tab;
    }
    window.scrollTo({ top: 0 });
  };

  const openCalendarDate = (dateKey: string) => {
    setFocusDateKey(dateKey);
    navigate('calendar');
  };

  return (
    <div className="site-shell">
      <WaterBackdrop />

      <header className="site-header">
        <div className="site-header-inner">
          <button type="button" className="brand-btn" onClick={() => navigate('home')}>
            <span className="brand-polaroid" aria-hidden="true">
              <img src="/ava.png" alt="" width={34} height={34} className="brand-avatar" />
            </span>
            <span className="brand-name">MASTgor</span>
          </button>

          <nav className="nav-tabs" aria-label="Разделы сайта">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-current={activeTab === tab.id ? 'page' : undefined}
                className={`nav-tab ${activeTab === tab.id ? 'is-active' : ''}`}
                onClick={() => navigate(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          {IS_ADMIN && (
            <div className="admin-header-actions">
              <button type="button" className="btn btn-sm btn-ghost-light" onClick={handleSync}>
                Синхронизация
              </button>
              <button type="button" className="btn btn-sm btn-primary" onClick={handlePublish}>
                Пуш
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="site-main">
        {activeTab === 'home' && (
          <HomeTab
            games={calendarData.games}
            streams={streamsData.streams}
            calendar={calendarData.calendar}
            faq={faqList}
            loading={dataLoading}
            liveState={liveState}
            isAdmin={IS_ADMIN}
            onSaveFaq={handleSaveFaq}
            onOpenDate={openCalendarDate}
          />
        )}
        {activeTab === 'games' && (
          <GamesTab
            games={calendarData.games}
            streams={streamsData.streams}
            calendar={calendarData.calendar}
            loading={dataLoading}
            isAdmin={IS_ADMIN}
            onSaveGames={(nextGames) =>
              handleSaveCalendar({ ...calendarData, games: nextGames })
            }
          />
        )}
        {activeTab === 'suggestions' && (
          <SuggestionsTab
            suggestions={suggestions}
            loading={dataLoading}
            isAdmin={IS_ADMIN}
            twitchUser={twitchUser}
            authLoading={authLoading}
            myVotes={myVotes}
            onTwitchLogin={() => handleTwitchLogin('suggestions')}
            onTwitchLogout={handleTwitchLogout}
            onSubmitMySuggestion={handleViewerSubmitSuggestion}
            onDeleteMySuggestion={handleViewerDeleteSuggestion}
            onVoteMySuggestion={handleViewerVoteSuggestion}
            onAddSuggestion={handleAddSuggestion}
            onAcceptSuggestion={handleAcceptSuggestion}
            onDeleteSuggestion={handleDeleteSuggestion}
            onVoteSuggestion={handleVoteSuggestion}
          />
        )}
        {activeTab === 'calendar' && (
          <CalendarTab
            games={calendarData.games}
            streams={streamsData.streams}
            calendar={calendarData.calendar}
            focusDateKey={focusDateKey}
            onClearFocusDate={() => setFocusDateKey(null)}
            isAdmin={IS_ADMIN}
            onSaveStreams={handleSaveStreams}
          />
        )}
        {activeTab === 'fishing' && (
          <FishingTab
            twitchUser={twitchUser}
            authLoading={authLoading}
            onTwitchLogin={() => handleTwitchLogin('fishing')}
            onTwitchLogout={handleTwitchLogout}
            onNotify={showToast}
          />
        )}
      </main>

      <footer className="site-footer">
        <div className="site-footer-inner">
          <a href="https://www.twitch.tv/mastgor" target="_blank" rel="noopener noreferrer">
            twitch.tv/mastgor
          </a>
          <span className="footer-sep" aria-hidden="true">·</span>
          <a href="https://t.me/mastgor" target="_blank" rel="noopener noreferrer">
            t.me/mastgor
          </a>
        </div>
      </footer>

      {toast && (
        <div className={`admin-toast ${toast.isError ? 'is-error' : ''}`} role="status">
          {toast.text}
        </div>
      )}
    </div>
  );
}

export default App;
