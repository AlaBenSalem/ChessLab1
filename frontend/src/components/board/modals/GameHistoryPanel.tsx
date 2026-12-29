import { useCallback, useEffect, useState } from 'react';
import { Clock3, History, Loader2, Trash2, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import { deleteGame, getGame, listGames, type SavedGame } from '../../../lib/gamesApi';

interface Props {
  open: boolean;
  user: User | null;
  onClose: () => void;
  onReplay: (game: SavedGame) => void;
}

function formatDuration(seconds?: number): string | null {
  if (seconds === undefined) return null;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

function formatDate(value: string | null): string {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

const resultClass: Record<SavedGame['result'], string> = {
  win: 'text-emerald-300',
  loss: 'text-rose-300',
  draw: 'text-amber-300',
  unfinished: 'text-stone-400',
};

export function GameHistoryPanel({ open, user, onClose, onReplay }: Props) {
  const [games, setGames] = useState<SavedGame[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadFirstPage = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const page = await listGames(user);
      setGames(page.games);
      setCursor(page.nextCursor);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load your game history.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (open) void loadFirstPage();
  }, [open, loadFirstPage]);

  const loadMore = async () => {
    if (!user || !cursor || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const page = await listGames(user, { cursor });
      setGames((current) => [...current, ...page.games]);
      setCursor(page.nextCursor);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load more games.');
    } finally {
      setLoadingMore(false);
    }
  };

  const replay = async (game: SavedGame) => {
    if (!user) return;
    setOpeningId(game.id);
    setError(null);
    try {
      onReplay(await getGame(user, game.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not open this game.');
    } finally {
      setOpeningId(null);
    }
  };

  const remove = async (game: SavedGame) => {
    if (!user || !window.confirm('Delete this saved game? This cannot be undone.')) return;
    setError(null);
    try {
      await deleteGame(user, game.id);
      setGames((current) => current.filter((item) => item.id !== game.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete this game.');
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/65" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="flex h-full w-full max-w-xl flex-col border-l border-white/10 bg-[#1c1c1c] shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="game-history-title">
        <header className="flex items-center justify-between border-b border-white/10 px-5 py-4 sm:px-7">
          <div className="flex items-center gap-3">
            <History className="text-orange-300" size={21} aria-hidden />
            <div>
              <h2 id="game-history-title" className="text-lg font-semibold text-white">Game history</h2>
              <p className="text-xs text-stone-400">Your saved completed games</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close game history" className="grid h-9 w-9 place-items-center rounded-lg text-stone-400 hover:bg-white/10 hover:text-white">
            <X size={19} />
          </button>
        </header>

        {error && <p className="mx-5 mt-4 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200 sm:mx-7" role="alert">{error}</p>}

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-stone-300" role="status"><Loader2 size={18} className="animate-spin" />Loading your games…</div>
          ) : games.length === 0 ? (
            <div className="py-16 text-center">
              <p className="font-medium text-stone-200">No saved games yet</p>
              <p className="mt-2 text-sm text-stone-400">Completed games you play while signed in will appear here.</p>
            </div>
          ) : (
            <ul className="space-y-3">
              {games.map((game) => {
                const opponent = game.userColor === 'white' ? game.blackPlayer : game.whitePlayer;
                const duration = formatDuration(game.duration);
                return (
                  <li key={game.id} className="rounded-2xl border border-white/10 bg-white/[0.035] p-4">
                    <div className="flex items-start justify-between gap-3">
                      <button type="button" onClick={() => void replay(game)} disabled={openingId !== null} className="min-w-0 flex-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400">
                        <span className="block truncate font-semibold text-stone-100">vs {opponent}</span>
                        <span className="mt-1 block text-xs text-stone-400">{formatDate(game.playedAt)} · {game.gameMode === 'computer' ? 'Computer' : game.gameMode === 'multiplayer' ? 'Multiplayer' : 'Local'}</span>
                      </button>
                      <span className={`shrink-0 rounded-full bg-white/[0.06] px-2.5 py-1 text-xs font-semibold capitalize ${resultClass[game.result]}`}>{game.result}</span>
                      <button type="button" onClick={() => void remove(game)} aria-label={`Delete game against ${opponent}`} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-stone-500 hover:bg-rose-500/10 hover:text-rose-300">
                        <Trash2 size={16} />
                      </button>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-400">
                      {game.ratingSnapshot && <span className="font-semibold text-orange-200">Rated · {game.ratingSnapshot.ratingType === 'multiplayer' ? 'Multiplayer' : 'Computer'} rating {game.ratingSnapshot.ratingChange >= 0 ? '+' : ''}{game.ratingSnapshot.ratingChange}</span>}
                      {game.opening && <span>{game.opening.eco ? `${game.opening.eco} · ` : ''}{game.opening.name}</span>}
                      {duration && <span className="inline-flex items-center gap-1"><Clock3 size={13} />{duration}</span>}
                      {openingId === game.id && <span className="inline-flex items-center gap-1 text-orange-200"><Loader2 size={13} className="animate-spin" />Opening…</span>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {!loading && cursor && (
            <button type="button" onClick={() => void loadMore()} disabled={loadingMore} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-medium text-stone-200 hover:bg-white/10 disabled:opacity-60">
              {loadingMore && <Loader2 size={16} className="animate-spin" />}
              {loadingMore ? 'Loading…' : 'Load more games'}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
