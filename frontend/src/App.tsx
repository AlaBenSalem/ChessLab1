import { useEffect, useState } from "react";
import { AuthPage, type AuthMode, type AuthValues } from "./components/auth/AuthPage";
import { Board } from "./components/board/Board";
import { useAuth } from "./auth/AuthProvider";
import { LandingPage, type LandingAuthMode, type LandingLaunchMode } from "./components/landing/LandingPage";

const GUEST_SESSION_KEY = "chesslab.guest-session";

interface GuestSession {
  name: string;
  email: string;
}

function readGuestSession(): GuestSession | null {
  try {
    const value = sessionStorage.getItem(GUEST_SESSION_KEY);
    if (!value) return null;
    const session = JSON.parse(value) as Partial<GuestSession>;
    if (session.name !== "Guest player" || session.email !== "") return null;
    return { name: session.name, email: "" };
  } catch {
    return null;
  }
}

export default function App() {
  const [path, setPath] = useState(() => {
    const current = `${window.location.pathname}${window.location.search}`;
    if (current.startsWith("/room/") || current === "/play/friend") {
      try { sessionStorage.setItem("chesslab.return-to", current); } catch { /* storage may be disabled */ }
    }
    return window.location.pathname;
  });
  const [guest, setGuest] = useState<GuestSession | null>(readGuestSession);
  const [authMode, setAuthMode] = useState<AuthMode | null>(null);
  const [launchMode, setLaunchMode] = useState<Exclude<LandingLaunchMode, "friend">>("game");
  const { user, profile, loading, startupError, profileSyncing, retryProfileSync, signIn, signUp, signOut } = useAuth();

  const navigate = (nextPath: string) => {
    window.history.pushState({}, "", nextPath);
    setPath(window.location.pathname);
  };

  useEffect(() => {
    const onPopState = () => setPath(window.location.pathname);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (user) {
      try { sessionStorage.removeItem("chesslab.return-to"); } catch { /* storage may be disabled */ }
    }
  }, [user]);

  const playAsGuest = async (mode: Exclude<LandingLaunchMode, "friend"> = launchMode) => {
    await signOut();
    setLaunchMode(mode);
    const session = { name: "Guest player", email: "" };
    sessionStorage.setItem(GUEST_SESSION_KEY, JSON.stringify(session));
    setGuest(session);
  };

  const leaveSession = async () => {
    sessionStorage.removeItem(GUEST_SESSION_KEY);
    setGuest(null);
    setAuthMode(null);
    setLaunchMode("game");
    await signOut();
  };

  const authenticateFromLanding = (mode: LandingAuthMode, afterLoginMode: LandingLaunchMode = "game") => {
    if (afterLoginMode === "friend") {
      navigate("/play/friend");
      return;
    }
    setLaunchMode(afterLoginMode);
    setAuthMode(mode);
  };

  const startFromLanding = (mode?: LandingLaunchMode) => {
    if (mode === "friend") navigate("/play/friend");
    else void playAsGuest(mode ?? "game");
  };

  const submitAuth = async (mode: AuthMode, values: AuthValues) => {
    if (mode === "signup") {
      await signUp(values.name, values.email, values.password);
    } else {
      await signIn(values.email, values.password);
    }
    try {
      const returnTo = sessionStorage.getItem("chesslab.return-to");
      if (returnTo?.startsWith("/room/") || returnTo === "/play/friend") {
        sessionStorage.removeItem("chesslab.return-to");
        navigate(returnTo);
      }
    } catch { /* route remains available through the current URL */ }
  };

  if (loading) {
    return (
      <main className="grid min-h-[100dvh] place-items-center bg-[#1c1c1c] text-sm text-stone-300" aria-live="polite">
        Loading your ChessLab session…
      </main>
    );
  }

  if (user) {
    return (
      <div className="h-[100dvh] w-full overflow-hidden bg-ui-bg">
        {startupError && (
          <div role="status" className="fixed left-1/2 top-3 z-[100] w-[min(92vw,42rem)] -translate-x-1/2 rounded-xl border border-amber-300/30 bg-[#211b12]/95 px-4 py-3 text-sm text-amber-100 shadow-xl">
            <div>You are signed in, but account profile setup is pending: {startupError}</div>
            <button
              type="button"
              className="mt-2 rounded-md border border-amber-200/40 px-3 py-1.5 text-xs font-medium hover:bg-amber-100/10 disabled:cursor-wait disabled:opacity-60"
              onClick={() => void retryProfileSync()}
              disabled={profileSyncing}
            >
              {profileSyncing ? "Retrying profile sync…" : "Retry profile sync"}
            </button>
          </div>
        )}
        <Board
          userName={profile?.displayName || user.displayName || user.email || "ChessLab player"}
          userEmail={profile?.email ?? user.email ?? ""}
          onSignOut={leaveSession}
          onNavigate={navigate}
          initialFriendMatchOpen={path === "/play/friend" || path.startsWith("/room/")}
          initialFriendRoomId={path.match(/^\/room\/([^/]+)\/?$/)?.[1] ? decodeURIComponent(path.match(/^\/room\/([^/]+)\/?$/)![1]!) : null}
          initialMode={launchMode}
        />
      </div>
    );
  }

  if (path === "/play/friend" || path.startsWith("/room/")) {
    return <AuthPage
      onSubmit={submitAuth}
      authError={startupError}
      onBack={() => {
        try { sessionStorage.removeItem("chesslab.return-to"); } catch { /* storage may be disabled */ }
        navigate("/");
      }}
    />;
  }

  if (!guest) {
    if (authMode) {
      return <AuthPage onSubmit={submitAuth} onGuest={() => void playAsGuest()} onBack={() => setAuthMode(null)} authError={startupError} />;
    }
    return <LandingPage onStart={startFromLanding} onAuthenticate={authenticateFromLanding} />;
  }

  return (
    <div className="h-[100dvh] w-full overflow-hidden bg-ui-bg">
      <Board userName={guest.name} userEmail={guest.email} onSignOut={leaveSession} initialMode={launchMode} />
    </div>
  );
}
