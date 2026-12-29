import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { LogOut, UserRound } from "lucide-react";
import type { User } from 'firebase/auth';
import { getRatingHistory, getRatings, type RatingHistoryEntry, type UserRatings } from '../../../lib/gamesApi';
import { getAccountMenuPosition } from './accountMenuPosition';

interface Props {
  name: string;
  email: string;
  onSignOut: () => void;
  user: User | null;
}

export function UserActions({ name, email, onSignOut, user }: Props) {
  const [open, setOpen] = useState(false);
  const [ratings, setRatings] = useState<UserRatings | null>(null);
  const [ratingHistory, setRatingHistory] = useState<RatingHistoryEntry[]>([]);
  const [ratingError, setRatingError] = useState<string | null>(null);
  const [menuPosition, setMenuPosition] = useState({ top: 12, left: 72 });
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const positionMenu = useCallback(() => {
    const rect = rootRef.current?.getBoundingClientRect();
    if (!rect) return;
    const menuRect = menuRef.current?.getBoundingClientRect();
    setMenuPosition(getAccountMenuPosition(
      rect,
      { width: window.innerWidth, height: window.innerHeight },
      { width: menuRect?.width ?? 256, height: menuRect?.height ?? 260 },
    ));
  }, []);

  const toggleMenu = () => {
    if (!open) positionMenu();
    setOpen((value) => !value);
  };

  useLayoutEffect(() => {
    if (!open) return;
    positionMenu();
    const observer = new ResizeObserver(positionMenu);
    if (menuRef.current) observer.observe(menuRef.current);
    window.addEventListener("resize", positionMenu);
    window.addEventListener("scroll", positionMenu, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", positionMenu);
      window.removeEventListener("scroll", positionMenu, true);
    };
  }, [open, positionMenu]);

  useEffect(() => {
    if (!open) return;

    if (user) {
      let active = true;
      void Promise.all([getRatings(user), getRatingHistory(user, 4)]).then(([ratings, history]) => {
        if (active) {
          setRatings(ratings);
          setRatingHistory(history);
          setRatingError(null);
        }
      }).catch((cause: unknown) => { if (active) setRatingError(cause instanceof Error ? cause.message : 'Ratings are temporarily unavailable.'); });
      return () => { active = false; };
    }
  }, [open, user]);

  const computerRating = ratings?.computer ?? null;

  useEffect(() => {
    if (!open) return;

    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative z-30 shrink-0">
      <button
        type="button"
        aria-label="Open account menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggleMenu}
        className="grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-stone-300 shadow-sm transition hover:border-orange-400/50 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400"
      >
        <UserRound size={18} aria-hidden />
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Account"
          className="z-[100] w-64 max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain rounded-2xl border border-white/10 bg-[#202020] p-2 shadow-[0_20px_60px_rgba(0,0,0,0.55)]"
          style={{ position: "fixed", top: menuPosition.top, left: menuPosition.left, maxHeight: "calc(100dvh - 1rem)" }}
        >
          <div className="flex items-center gap-3 rounded-xl px-3 py-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-orange-400/15 text-orange-300">
              <UserRound size={19} aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-stone-100">
                {name}
              </span>
              <span className="mt-0.5 block truncate text-xs text-stone-400">
                {email || "Guest session"}
              </span>
            </span>
          </div>

          <div className="my-1 h-px bg-white/[0.08]" />

          {user && <section aria-label="Computer rating" className="rounded-xl px-3 py-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-stone-400">Computer ELO</span>
              <span className="text-lg font-extrabold tabular-nums text-orange-200">{computerRating?.rating ?? '—'}</span>
            </div>
            {computerRating ? <>
              <p className="mt-1 text-xs text-stone-400">{computerRating.provisional ? 'Provisional' : 'Established'} · highest {computerRating.highestRating} · {computerRating.gamesPlayed} rated games</p>
              <p className="mt-1 text-xs text-stone-500">{computerRating.wins} wins · {computerRating.losses} losses · {computerRating.draws} draws</p>
              {ratingHistory.length > 0 && <ul className="mt-2 space-y-1 border-t border-white/[0.08] pt-2">
                {ratingHistory.map(entry => <li key={entry.id} className="flex justify-between text-xs text-stone-400"><span>{entry.ratingBefore} → {entry.ratingAfter}</span><span className={entry.ratingChange >= 0 ? 'text-emerald-300' : 'text-rose-300'}>{entry.ratingChange >= 0 ? '+' : ''}{entry.ratingChange}</span></li>)}
              </ul>}
              <div className="mt-2 border-t border-white/[0.08] pt-2" aria-label="Multiplayer ratings">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-stone-500">Multiplayer ELO</p>
                <div className="mt-1 flex justify-between gap-2 text-xs text-stone-400">
                  <span>Rapid {ratings?.multiplayer.rapid.rating ?? '—'}</span>
                  <span>Blitz {ratings?.multiplayer.blitz.rating ?? '—'}</span>
                  <span>Bullet {ratings?.multiplayer.bullet.rating ?? '—'}</span>
                </div>
              </div>
            </> : ratingError ? <p role="status" className="mt-1 text-xs text-amber-200">{ratingError}</p> : <p className="mt-1 text-xs text-stone-500">Loading rating…</p>}
          </section>}

          <div className="my-1 h-px bg-white/[0.08]" />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onSignOut();
            }}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-stone-300 transition hover:bg-white/[0.06] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400"
          >
            <LogOut size={17} aria-hidden />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
