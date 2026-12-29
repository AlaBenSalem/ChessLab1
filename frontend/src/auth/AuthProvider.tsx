import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  setPersistence,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from "firebase/auth";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { firebaseAuth } from "../lib/firebase";
import { fetchWithTimeout } from "./fetchWithTimeout";
import { authenticatedFetch } from "./authenticatedFetch";

interface AuthContextValue {
  user: User | null;
  profile: AccountProfile | null;
  loading: boolean;
  startupError: string | null;
  profileSyncing: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (
    displayName: string,
    email: string,
    password: string,
  ) => Promise<void>;
  signOut: () => Promise<void>;
  retryProfileSync: () => Promise<void>;
}

interface ApiErrorBody {
  error?: { code?: string; message?: string; firebaseCode?: string; firebaseMessage?: string };
}

export interface AccountProfile {
  uid: string;
  displayName: string;
  email: string | null;
  photoURL: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  lastLoginAt: string | null;
  role: 'user' | 'admin';
  rating: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  settings?: Record<string, unknown>;
}

interface ProfileResponse extends ApiErrorBody {
  user?: AccountProfile;
  profilePending?: boolean;
  profileSyncReason?: "missing" | "unavailable";
}

class AuthApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const AuthContext = createContext<AuthContextValue | null>(null);
const apiBase = (import.meta.env.VITE_API_BASE_URL ?? "")
  .trim()
  .replace(/\/$/, "");

async function profileRequest(
  user: User,
  create: boolean,
  displayName?: string,
): Promise<ProfileResponse> {
  const name = displayName?.trim() || user.displayName?.trim();
  let response: Response;
  try {
    response = await authenticatedFetch(user, `${apiBase}/api/auth/${create ? "profile" : "me"}`, {
      method: create ? "POST" : "GET",
      headers: {
        ...(create ? { "Content-Type": "application/json" } : {}),
      },
      ...(create
        ? { body: JSON.stringify(name ? { displayName: name } : {}) }
        : {}),
    }, fetchWithTimeout);
  } catch {
    throw new Error(
      "ChessLab's account service is not responding. You are signed in; profile setup will retry next time.",
    );
  }

  const body = (await response.json().catch(() => ({}))) as ProfileResponse;
  if (!response.ok) {
    const diagnostic = import.meta.env.DEV && body.error?.firebaseCode
      ? ` (Firebase ${body.error.firebaseCode}: ${body.error.firebaseMessage ?? 'read failed'})`
      : '';
    throw new AuthApiError(
      `${body.error?.message ?? "Your account profile could not be loaded."}${diagnostic}`,
      response.status,
      body.error?.code,
    );
  }
  return body;
}

export async function ensureProfile(user: User): Promise<ProfileResponse> {
  let result: ProfileResponse;
  try {
    result = await profileRequest(user, false);
  } catch (error) {
    if (!(error instanceof AuthApiError) || error.status !== 404) throw error;
    return profileRequest(user, true, user.displayName ?? undefined);
  }
  // /me intentionally returns 200 with a fallback profile when the Firestore
  // document is missing; synchronize that account instead of treating it as ready.
  if (result.profilePending && result.profileSyncReason === "missing") {
    return profileRequest(user, true, user.displayName ?? undefined);
  }
  return result;
}

function profilePendingMessage(reason?: ProfileResponse["profileSyncReason"]): string {
  return reason === "missing"
    ? "Your Firebase account is active. Its ChessLab profile has not been saved yet. Retry profile sync when Firestore is available."
    : "Your Firebase account is active using Firebase account details. Firestore profile data is temporarily unavailable; you can retry sync later.";
}

export function firebaseAuthErrorMessage(error: unknown): string {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String(error.code)
      : "";

  if (error instanceof AuthApiError) return error.message;
  if (code === "auth/email-already-in-use")
    return "An account already exists for this email. Sign in instead.";
  if (code === "auth/invalid-email") return "Enter a valid email address.";
  if (
    code === "auth/weak-password" ||
    code === "auth/password-does-not-meet-requirements"
  ) {
    return "Choose a stronger password that meets the account password requirements.";
  }
  if (
    code === "auth/invalid-credential" ||
    code === "auth/wrong-password" ||
    code === "auth/user-not-found"
  ) {
    return "The email or password is incorrect.";
  }
  if (code === "auth/user-disabled")
    return "This account has been disabled. Contact ChessLab support.";
  if (code === "auth/too-many-requests")
    return "Too many attempts. Wait a little while and try again.";
  if (code === "auth/network-request-failed")
    return "Could not reach Firebase. Check your connection and try again.";
  if (code === "auth/configuration-not-found") {
    return "Firebase Authentication has not been initialized for this project. In Firebase Console, open Authentication, click Get started, and enable Email/Password. Also confirm this web API key belongs to project cheab-3a39e.";
  }
  if (code === "auth/operation-not-allowed")
    return "Email and password sign-in is not enabled for this Firebase project yet.";
  if (code === "auth/invalid-api-key")
    return "The Firebase web API key is invalid. Copy the Web API key from project cheab-3a39e settings.";
  if (error instanceof Error && error.message) return error.message;
  return "Something went wrong. Try again in a moment.";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [startupError, setStartupError] = useState<string | null>(null);
  const [profileSyncing, setProfileSyncing] = useState(false);

  useEffect(() => {
    if (!firebaseAuth) {
      setLoading(false);
      return;
    }
    const auth = firebaseAuth;

    let active = true;
    let firstAuthEvent = true;
    let unsubscribe: (() => void) | undefined;

    void setPersistence(auth, browserLocalPersistence)
      .then(() => {
        if (!active) return;
        unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
          if (!firstAuthEvent) {
            setUser(currentUser);
            if (!currentUser) setProfile(null);
            return;
          }
          firstAuthEvent = false;
          // Firebase session restoration controls the app loader. Profile sync
          // is best-effort and must never block a valid Firebase session.
          setUser(currentUser);
          setLoading(false);
          setStartupError(null);
          if (currentUser) {
            void ensureProfile(currentUser)
              .then((result) => {
                if (active && auth.currentUser?.uid === currentUser.uid) {
                  setProfile(result.user ?? null);
                  setStartupError(result.profilePending ? profilePendingMessage(result.profileSyncReason) : null);
                }
              })
              .catch((error: unknown) => {
                if (active && auth.currentUser?.uid === currentUser.uid) setStartupError(firebaseAuthErrorMessage(error));
              });
          }
        });
      })
      .catch((error: unknown) => {
        if (active) {
          setStartupError(firebaseAuthErrorMessage(error));
          setLoading(false);
        }
      });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!firebaseAuth)
      throw new Error(
        "Firebase Authentication is not configured for this frontend.",
      );
    setStartupError(null);
    const credential = await signInWithEmailAndPassword(
      firebaseAuth,
      email.trim(),
      password,
    );
    setUser(credential.user);
    setProfile(null);
    setLoading(false);
    void ensureProfile(credential.user)
      .then((result) => {
        if (firebaseAuth.currentUser?.uid !== credential.user.uid) return;
        setProfile(result.user ?? null);
        setStartupError(result.profilePending ? profilePendingMessage(result.profileSyncReason) : null);
      })
      .catch((error: unknown) => setStartupError(firebaseAuthErrorMessage(error)));
  }, []);

  const signUp = useCallback(
    async (displayName: string, email: string, password: string) => {
      if (!firebaseAuth)
        throw new Error(
          "Firebase Authentication is not configured for this frontend.",
        );
      setStartupError(null);
      const credential = await createUserWithEmailAndPassword(
        firebaseAuth,
        email.trim(),
        password,
      );
      const name = displayName.trim();
      setUser(credential.user);
      setProfile(null);
      setLoading(false);
      // The backend updates the Firebase display name and creates the profile.
      // Keep this network request out of the account creation critical path.
      void profileRequest(credential.user, true, name)
        .then((result) => {
          if (firebaseAuth.currentUser?.uid !== credential.user.uid) return;
          setProfile(result.user ?? null);
          setStartupError(result.profilePending ? profilePendingMessage(result.profileSyncReason) : null);
        })
        .catch((error: unknown) => setStartupError(firebaseAuthErrorMessage(error)));
    },
    [],
  );

  const signOut = useCallback(async () => {
    if (firebaseAuth) await firebaseSignOut(firebaseAuth);
    setUser(null);
    setProfile(null);
    setStartupError(null);
  }, []);

  const retryProfileSync = useCallback(async () => {
    if (!user) return;
    setProfileSyncing(true);
    try {
      const result = await profileRequest(user, true, user.displayName ?? undefined);
      setProfile(result.user ?? null);
      setStartupError(null);
    } catch (error) {
      setStartupError(firebaseAuthErrorMessage(error));
    } finally {
      setProfileSyncing(false);
    }
  }, [user]);

  const value = useMemo(
    () => ({ user, profile, loading, startupError, profileSyncing, signIn, signUp, signOut, retryProfileSync }),
    [user, profile, loading, startupError, profileSyncing, signIn, signUp, signOut, retryProfileSync],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider.");
  return value;
}
