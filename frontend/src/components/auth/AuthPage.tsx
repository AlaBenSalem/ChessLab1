import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type FormEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Gamepad2,
  Loader2,
  Lock,
  LogIn,
  Mail,
  User,
  UserPlus,
  type LucideIcon,
} from "lucide-react";

export type AuthMode = "signin" | "signup";
export interface AuthValues {
  name: string;
  email: string;
  password: string;
}
interface Props {
  /** Connect your auth provider here. Throw an Error to show its message on the form. */
  onSubmit?: (mode: AuthMode, values: AuthValues) => Promise<void> | void;
  onGuest?: () => void;
  authError?: string | null;
  onBack?: () => void;
}

/* ───────────────────────── Motion constants ───────────────────────── */

// Checkerboard wipe used when switching between sign in / sign up.
const COLS = 6,
  ROWS = 9,
  STEP = 9,
  TILE_MS = 170;
const WIPE_MS = (COLS + ROWS - 2) * STEP + TILE_MS + 10; // time for the wipe to cover (or uncover) the form
const FADE_MS = 150; // reduced-motion fallback: simple cross-fade

// Pieces that pop out of the submit button. Files live in /public/pieces.
const PIECE_POOL = ["wP", "bP", "wP", "bP", "wN", "bN"];

const STYLES = `
@import url("https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400..800&display=swap");

.cl-auth{font-family:"Plus Jakarta Sans",ui-sans-serif,system-ui,sans-serif}
.cl-auth :is(input,button){font-family:inherit}

/* ── Hero scene ── */
@keyframes cl-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-16px)}}
.cl-float{animation:cl-float 4.5s ease-in-out infinite}
/* Animates the individual \`scale\` property so the inline translateZ() that places each glow in 3D is left alone. */
@keyframes cl-glow{0%,100%{opacity:.8;scale:1}50%{opacity:1;scale:1.08}}
.cl-glow{animation:cl-glow 4.5s ease-in-out infinite}

/* ── Card entrance + field error nudge ── */
@keyframes cl-card-in{from{opacity:0;transform:translateY(18px) scale(.97)}to{opacity:1;transform:none}}
.cl-card-in{animation:cl-card-in .7s cubic-bezier(.2,.9,.25,1.15) both}
@keyframes cl-shake{0%,100%{transform:translateX(0)}20%{transform:translateX(-5px)}40%{transform:translateX(5px)}60%{transform:translateX(-3px)}80%{transform:translateX(2px)}}
.cl-shake{animation:cl-shake .4s ease-in-out}

/* ── Mode toggle: springy thumb + hopping knight ── */
.cl-thumb{transition:transform .6s cubic-bezier(.3,1.45,.45,1);will-change:transform}
.cl-knight{transition:transform .6s cubic-bezier(.65,0,.35,1);will-change:transform}
@keyframes cl-stretch{0%{transform:scale(1,1)}30%{transform:scale(1.22,.9)}65%{transform:scale(.97,1.04)}100%{transform:scale(1,1)}}
.cl-stretch{animation:cl-stretch .6s ease-out}
/* The knight is invisible at rest: it pops in over the old tab, hops across and fades out on the new one. */
@keyframes cl-hop{
  0%{transform:translateY(0) scale(1,1);opacity:0}
  8%{transform:translateY(2px) scale(1.12,.84);opacity:1}
  42%{transform:translateY(-20px) rotate(-8deg) scale(.94,1.1);opacity:1}
  74%{transform:translateY(0) rotate(0) scale(1,1);opacity:1}
  82%{transform:translateY(1px) scale(1.14,.8);opacity:1}
  100%{transform:translateY(0) scale(1,1);opacity:0}
}
.cl-hop{animation:cl-hop .8s ease-in-out both;transform-origin:50% 100%}

/* ── Checkerboard wipe ── */
.cl-tile{will-change:transform;animation-duration:var(--tile-ms,170ms);animation-timing-function:cubic-bezier(.3,.9,.3,1);animation-fill-mode:both;animation-delay:var(--d,0ms)}
.cl-wipe-in .cl-tile{animation-name:cl-tile-in}
.cl-wipe-out .cl-tile{animation-name:cl-tile-out}
@keyframes cl-tile-in{from{transform:scale(0) rotate(-80deg)}to{transform:scale(1.04) rotate(0)}}
@keyframes cl-tile-out{from{transform:scale(1.04) rotate(0)}to{transform:scale(0) rotate(80deg)}}

/* ── Submit button: glow, press, spring back, ripple ── */
.cl-btn{position:relative;box-shadow:inset 0 1px 0 rgba(255,255,255,.4),0 10px 28px -8px rgba(249,115,22,.7);transition:transform .55s cubic-bezier(.3,2.2,.5,1),box-shadow .3s ease,opacity .2s ease;will-change:transform}
.cl-btn:hover:not(:disabled){transform:translateY(-1px);box-shadow:inset 0 1px 0 rgba(255,255,255,.45),0 14px 34px -8px rgba(249,115,22,.85)}
.cl-btn:active:not(:disabled){transform:translateY(2px) scale(.96);box-shadow:inset 0 1px 0 rgba(255,255,255,.3),0 4px 12px -6px rgba(249,115,22,.6);transition-duration:.07s}
.cl-clip{position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none}
.cl-ripple{position:absolute;border-radius:9999px;pointer-events:none;background:radial-gradient(circle,rgba(255,255,255,.6),rgba(255,255,255,.28) 45%,rgba(255,255,255,0) 70%);transform:scale(0);opacity:0;animation:cl-ripple .7s cubic-bezier(.2,.6,.3,1) forwards;will-change:transform,opacity}
@keyframes cl-ripple{0%{transform:scale(0);opacity:.9}100%{transform:scale(1);opacity:0}}

/* ── Piece burst: x, y (gravity) and spin live on separate layers so each can have its own easing ── */
.cl-p{position:absolute;left:0;top:0;width:0;height:0;animation:cl-px var(--dur) linear var(--delay) both;will-change:transform}
.cl-py{position:absolute;left:0;top:0;animation:cl-py var(--dur) linear var(--delay) both;will-change:transform}
.cl-pr{position:absolute;left:calc(var(--size) * -.5);top:calc(var(--size) * -.5);width:var(--size);height:var(--size);pointer-events:none;user-select:none;filter:drop-shadow(0 0 6px rgba(251,146,60,.45)) drop-shadow(0 3px 3px rgba(0,0,0,.4));animation:cl-pr var(--dur) ease-out var(--delay) both;will-change:transform,opacity}
@keyframes cl-px{to{transform:translate3d(var(--dx),0,0)}}
@keyframes cl-py{
  0%{transform:translate3d(0,0,0);animation-timing-function:cubic-bezier(.5,1,.89,1)}
  42%{transform:translate3d(0,var(--up),0);animation-timing-function:cubic-bezier(.11,0,.5,0)}
  100%{transform:translate3d(0,var(--down),0)}
}
@keyframes cl-pr{
  0%{transform:rotate(var(--rot0)) scale(0);opacity:0}
  7%{transform:rotate(var(--rot0)) scale(1.3);opacity:1}
  14%{transform:rotate(calc(var(--rot0) + var(--rot) * .12)) scale(1)}
  68%{opacity:1}
  100%{transform:rotate(calc(var(--rot0) + var(--rot))) scale(.85);opacity:0}
}

/* ── Reduced motion: keep feedback, drop the travel ── */
@media (prefers-reduced-motion:reduce){
  .cl-float,.cl-glow,.cl-card-in,.cl-shake,.cl-hop,.cl-stretch{animation:none}
  .cl-thumb,.cl-knight{transition-duration:.15s;transition-timing-function:ease}
  .cl-btn{transition:box-shadow .15s ease,opacity .15s ease}
  .cl-btn:hover:not(:disabled){transform:none}
  .cl-btn:active:not(:disabled){transform:translateY(2px)}
  .cl-ripple{transform:none;animation:cl-ripple-rm .35s ease-out forwards}
  @keyframes cl-ripple-rm{from{opacity:.5}to{opacity:0}}
}
`;

/* ───────────────────────── Helpers ───────────────────────── */

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

const rand = (min: number, max: number) => min + Math.random() * (max - min);

interface Particle {
  id: number;
  src: string;
  style: CSSProperties;
}
interface Burst {
  id: number;
  x: number;
  y: number;
  particles: Particle[];
}
interface Ripple {
  id: number;
  x: number;
  y: number;
  size: number;
}

/** Each piece gets its own fan angle, height, drift, fall distance, spin, size and timing. */
function makeBurst(id: number, x: number, y: number): Burst {
  const count = Math.round(rand(13, 17));
  const particles = Array.from({ length: count }, (_, i): Particle => {
    const angle = (rand(-64, 64) * Math.PI) / 180;
    const up = Math.cos(angle) * rand(120, 230) + 30;
    const dx = Math.sin(angle) * rand(140, 250);
    const spin = rand(70, 210) * (Math.random() < 0.5 ? -1 : 1);
    return {
      id: i,
      src: PIECE_POOL[Math.floor(Math.random() * PIECE_POOL.length)],
      style: {
        "--dx": `${dx.toFixed(1)}px`,
        "--up": `${(-up).toFixed(1)}px`,
        "--down": `${rand(70, 200).toFixed(1)}px`,
        "--dur": `${Math.round(rand(1100, 1650))}ms`,
        "--delay": `${Math.round(rand(0, 120))}ms`,
        "--rot0": `${rand(-28, 28).toFixed(1)}deg`,
        "--rot": `${spin.toFixed(1)}deg`,
        "--size": `${Math.round(rand(20, 32))}px`,
      } as CSSProperties,
    };
  });
  return { id, x, y, particles };
}

/* ───────────────────────── Page backdrop ───────────────────────── */

/** Dark base, orange corner glows, sweeping arc lines and two ghosted pieces. */
function Backdrop() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
    >
      <div className="absolute inset-0 bg-[radial-gradient(70%_65%_at_30%_50%,#1d1d1d_0%,#131313_55%,#0d0d0d_100%)]" />
      <div className="absolute -right-32 -top-32 h-[520px] w-[520px] rounded-full bg-orange-500/20 blur-[120px]" />
      <div className="absolute -bottom-48 right-[14%] h-[420px] w-[560px] rounded-full bg-orange-600/10 blur-[130px]" />

      <img
        src="/pieces/wN.svg"
        alt=""
        draggable={false}
        className="absolute left-[33%] top-[6%] hidden w-[15%] opacity-[0.045] blur-[2px] lg:block"
      />
      <img
        src="/pieces/wK.svg"
        alt=""
        draggable={false}
        className="absolute left-[51%] top-[20%] hidden w-[7%] opacity-[0.045] blur-[2px] lg:block"
      />

      <svg
        className="absolute inset-0 h-full w-full"
        viewBox="0 0 1804 872"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
      >
        <defs>
          <linearGradient id="cl-arc" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fb923c" stopOpacity="0" />
            <stop offset="0.6" stopColor="#fb923c" stopOpacity="0.75" />
            <stop offset="1" stopColor="#f97316" stopOpacity="0.2" />
          </linearGradient>
          <linearGradient id="cl-arc-soft" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fb923c" stopOpacity="0" />
            <stop offset="0.7" stopColor="#fb923c" stopOpacity="0.3" />
            <stop offset="1" stopColor="#f97316" stopOpacity="0.05" />
          </linearGradient>
        </defs>
        {/* top right */}
        <path
          d="M1330 150 C1500 120 1640 70 1800 -10"
          stroke="url(#cl-arc)"
          strokeWidth="14"
          opacity="0.14"
        />
        <path
          d="M1330 150 C1500 120 1640 70 1800 -10"
          stroke="url(#cl-arc)"
          strokeWidth="2"
        />
        <path
          d="M1250 -10 C1500 60 1700 160 1810 330"
          stroke="url(#cl-arc-soft)"
          strokeWidth="1.5"
        />
        {/* bottom */}
        <path
          d="M820 890 C920 800 1020 770 1150 770"
          stroke="url(#cl-arc)"
          strokeWidth="2"
        />
        <path
          d="M1480 890 C1600 800 1700 730 1810 690"
          stroke="url(#cl-arc-soft)"
          strokeWidth="2"
        />
        {/* thin orbit around the board */}
        <path
          d="M170 350 C195 240 320 150 480 150"
          stroke="url(#cl-arc-soft)"
          strokeWidth="1.5"
        />
      </svg>
    </div>
  );
}

/* ───────────────────────── Hero scene ───────────────────────── */

/* Pieces stand on the board in column/row cells (fractions allowed). The hero knight is the logo's piece. */
const PIECES: {
  src: string;
  c: number;
  r: number;
  s: number;
  hero?: boolean;
}[] = [
  { src: "bP", c: 2.5, r: 0.7, s: 1.5 },
  { src: "bN", c: 5.5, r: 0.9, s: 1.7 },
  { src: "wK", c: 1.6, r: 4, s: 2 },
  { src: "wN", c: 4.6, r: 3, s: 2.8, hero: true },
];
const TILT_X = 62,
  TILT_Z = -36;

// The board's slab thickness, lit orange from the top edge down to the underside.
const EDGE = [
  "#ffb45e",
  "#fd9a3c",
  "#f98324",
  "#ec6c14",
  "#d95a0d",
  "#bf4a0b",
  "#9f3d0b",
  "#7c300a",
];
const EDGE_STEP = 3;

/** Swap this for rendered artwork (e.g. `/pieces/3d/${code}.png`) to get the glossy look. */
const pieceSrc = (code: string) => `/pieces/${code}.svg`;

const GLOW_SOFT =
  "radial-gradient(closest-side, rgba(251,146,60,.5), rgba(234,88,12,.2) 55%, rgba(234,88,12,0) 100%)";
const GLOW_HOT =
  "radial-gradient(closest-side, rgba(251,146,60,.75) 0%, rgba(249,115,22,.38) 40%, rgba(234,88,12,0) 75%)";

function Scene() {
  const ref = useRef<HTMLDivElement>(null);
  const tilt = (x: number, y: number) => {
    ref.current?.style.setProperty("--ry", `${x}deg`);
    ref.current?.style.setProperty("--rx", `${y}deg`);
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    tilt(
      ((e.clientX - r.left) / r.width - 0.5) * 16,
      -((e.clientY - r.top) / r.height - 0.5) * 10,
    );
  };
  const keep = `rotateZ(calc(${-TILT_Z}deg - var(--ry, 0deg))) rotateX(calc(${-TILT_X}deg - var(--rx, 0deg)))`;

  return (
    <div
      onPointerMove={onMove}
      onPointerLeave={() => tilt(0, 0)}
      className="relative hidden min-h-[280px] flex-1 items-center justify-center lg:flex"
      style={{ perspective: 1500 }}
    >
      {/* Atmospheric orange glow behind the whole scene */}
      <div
        className="cl-glow pointer-events-none absolute inset-0 m-auto aspect-square h-[150%] rounded-full"
        style={{ background: GLOW_SOFT }}
      />
      <div className="pointer-events-none absolute h-[80%] w-[70%] rounded-full bg-orange-500/20 blur-[110px]" />
      <div
        ref={ref}
        className="relative aspect-square shrink-0 transition-transform duration-200 ease-out"
        style={{
          width: "min(32vw, 520px, 66vh)",
          transformStyle: "preserve-3d",
          transform: `rotateX(calc(${TILT_X}deg + var(--rx, 0deg))) rotateZ(calc(${TILT_Z}deg + var(--ry, 0deg)))`,
        }}
      >
        <div
          className="absolute inset-0 rounded-[26px] bg-black/70 blur-2xl"
          style={{ transform: "translateZ(-80px)" }}
        />
        {/* Orange light spilling out from under the board */}
        <div
          className="cl-glow pointer-events-none absolute inset-[-18%] rounded-[40%]"
          style={{ transform: "translateZ(-52px)", background: GLOW_SOFT }}
        />
        <div
          className="absolute inset-0 rounded-[26px] bg-orange-800 shadow-[0_0_90px_14px_rgba(234,88,12,0.55)]"
          style={{
            transform: `translateZ(${-(EDGE.length + 1) * EDGE_STEP}px)`,
          }}
        />
        {/* Slab thickness */}
        {EDGE.map((color, i) => (
          <div
            key={color}
            className="absolute inset-0 rounded-[26px]"
            style={{
              transform: `translateZ(${-(i + 1) * EDGE_STEP}px)`,
              background: color,
            }}
          />
        ))}
        {/* Board surface */}
        <div className="absolute inset-0 grid grid-cols-8 overflow-hidden rounded-[26px] ring-2 ring-orange-400/80 shadow-[0_0_45px_rgba(251,146,60,0.4)]">
          {Array.from({ length: 64 }, (_, i) => (
            <div
              key={i}
              className={
                (Math.floor(i / 8) + (i % 8)) % 2
                  ? "bg-[#1a1a1a]"
                  : "bg-[#2e2e2e]"
              }
            />
          ))}
        </div>
        {/* Rim light + glossy sheen */}
        <div
          className="pointer-events-none absolute inset-0 rounded-[26px] bg-gradient-to-br from-white/[0.08] via-transparent to-orange-500/10 shadow-[inset_0_0_38px_rgba(251,146,60,0.32)]"
          style={{ transform: "translateZ(0.5px)" }}
        />
        {PIECES.map(({ src, c, r, s, hero }) => (
          <div
            key={src + c + r}
            className="absolute"
            style={{
              left: `${c * 12.5}%`,
              top: `${r * 12.5}%`,
              width: "12.5%",
              height: "12.5%",
              transformStyle: "preserve-3d",
            }}
          >
            {/* Pool of orange light on the board around the knight */}
            {hero && (
              <div
                className="cl-glow pointer-events-none absolute inset-[-110%] rounded-full"
                style={{ transform: "translateZ(1px)", background: GLOW_HOT }}
              />
            )}
            <div
              className="absolute inset-[10%] rounded-full bg-black/60 blur-md"
              style={{ transform: "translateZ(2px)" }}
            />
            {/* Sized by width (not transform: scale) so the sprite is rasterised at its real size and stays sharp. */}
            <div
              className="absolute bottom-0"
              style={{
                width: `${s * 100}%`,
                left: `${((1 - s) / 2) * 100}%`,
                transformOrigin: "50% 100%",
                transform: keep,
              }}
            >
              <img
                src={pieceSrc(src)}
                alt=""
                draggable={false}
                decoding="async"
                className={`relative block w-full ${hero ? "cl-float drop-shadow-[0_0_16px_rgba(251,146,60,0.65),0_0_44px_rgba(249,115,22,0.45)]" : "drop-shadow-[0_10px_8px_rgba(0,0,0,0.55)]"}`}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ───────────────────────── Form pieces ───────────────────────── */

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  icon: LucideIcon;
  error?: string;
  right?: ReactNode;
}

function Field({ label, icon: Icon, error, right, id, ...input }: FieldProps) {
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-2 block text-sm font-semibold text-white"
      >
        {label}
      </label>
      <div
        className={`group flex h-[46px] items-center gap-3 rounded-2xl border bg-black/40 px-4 transition focus-within:border-orange-400 focus-within:ring-2 focus-within:ring-orange-400/30 ${error ? "cl-shake border-red-400/70" : "border-white/10"}`}
      >
        <Icon
          size={18}
          className="shrink-0 text-stone-400 transition-colors group-focus-within:text-orange-400"
          aria-hidden
        />
        <input
          id={id}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className="h-full min-w-0 flex-1 bg-transparent text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none"
          {...input}
        />
        {right}
      </div>
      {error && (
        <p
          id={`${id}-error`}
          className="mt-1.5 text-xs leading-relaxed text-red-300"
        >
          {error}
        </p>
      )}
    </div>
  );
}

const TABS: { id: AuthMode; label: string; icon: LucideIcon }[] = [
  { id: "signin", label: "Sign in", icon: LogIn },
  { id: "signup", label: "Sign up", icon: UserPlus },
];

/**
 * Segmented control with an orange-outlined thumb that stretches and springs to
 * the chosen tab. A knight pops in above the toggle, hops across to the new tab
 * and fades away. `switches` re-keys the animated nodes so the hop replays on
 * every toggle (and not on first paint).
 */
function ModeToggle({
  tab,
  switches,
  onChange,
}: {
  tab: AuthMode;
  switches: number;
  onChange: (mode: AuthMode) => void;
}) {
  const idx = tab === "signup" ? 1 : 0;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const next: AuthMode | null =
      e.key === "ArrowRight" || e.key === "End"
        ? "signup"
        : e.key === "ArrowLeft" || e.key === "Home"
          ? "signin"
          : null;
    if (!next) return;
    e.preventDefault();
    onChange(next);
    document.getElementById(`tab-${next}`)?.focus();
  };

  return (
    <div className="relative">
      <div
        className="cl-knight pointer-events-none absolute -top-[30px] left-0 z-10 flex w-1/2 justify-center"
        style={{ transform: `translateX(${idx * 100}%)` }}
        aria-hidden
      >
        {/* The knight sprite faces left; flip it so it faces its direction of travel. */}
        <span
          className="block"
          style={{ transform: `scaleX(${idx ? -1 : 1})` }}
        >
          <img
            key={switches}
            src="/pieces/wN.svg"
            alt=""
            draggable={false}
            className={`block h-[30px] w-[30px] opacity-0 drop-shadow-[0_4px_4px_rgba(0,0,0,0.5)] ${switches ? "cl-hop" : ""}`}
          />
        </span>
      </div>

      <div
        role="tablist"
        aria-label="Account"
        onKeyDown={onKeyDown}
        className="relative grid grid-cols-2 rounded-2xl bg-white/[0.05] p-1 shadow-[inset_0_2px_6px_rgba(0,0,0,0.35)]"
      >
        <span
          aria-hidden
          className="cl-thumb pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-4px)]"
          style={{ transform: `translateX(${idx * 100}%)` }}
        >
          <span
            key={switches}
            className={`block h-full w-full rounded-[14px] border-[1.5px] border-orange-400 bg-gradient-to-b from-[#2b1d10] to-[#1c130b] shadow-[0_0_20px_rgba(251,146,60,0.28),inset_0_0_14px_rgba(251,146,60,0.1)] ${switches ? "cl-stretch" : ""}`}
          />
        </span>
        {TABS.map((t) => (
          <button
            key={t.id}
            id={`tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            aria-controls="auth-panel"
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => onChange(t.id)}
            className={`relative z-10 flex h-[50px] flex-col items-center justify-center gap-0.5 rounded-[14px] text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400 ${tab === t.id ? "text-white" : "text-stone-400 hover:text-stone-200"}`}
          >
            <t.icon size={18} aria-hidden />
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Board-coloured tiles that flip in (cover) and out (reveal) as a diagonal sweep in the direction of travel. */
function TileWipe({ phase, dir }: { phase: "cover" | "reveal"; dir: 1 | -1 }) {
  return (
    <div
      aria-hidden
      className={`absolute inset-0 z-20 grid ${phase === "cover" ? "cl-wipe-in" : "cl-wipe-out"}`}
      style={
        {
          gridTemplateColumns: `repeat(${COLS}, 1fr)`,
          gridTemplateRows: `repeat(${ROWS}, 1fr)`,
          "--tile-ms": `${TILE_MS}ms`,
        } as CSSProperties
      }
    >
      {Array.from({ length: COLS * ROWS }, (_, i) => {
        const r = Math.floor(i / COLS);
        const c = i % COLS;
        const lead = dir === 1 ? c : COLS - 1 - c;
        const hot = (r * 3 + c * 5) % 7 === 0;
        return (
          <div
            key={i}
            className={`cl-tile ${hot ? "bg-orange-500" : (r + c) % 2 ? "bg-[#1f1f1f]" : "bg-[#303030]"}`}
            style={{ "--d": `${(lead + r) * STEP}ms` } as CSSProperties}
          />
        );
      })}
    </div>
  );
}

/* ───────────────────────── Page ───────────────────────── */

export function AuthPage({ onSubmit, onGuest, authError, onBack }: Props) {
  const reduced = usePrefersReducedMotion();

  // `tab` is what the toggle shows and leads; `mode` is what the form shows and
  // changes halfway through the wipe, while the tiles hide the swap.
  const [mode, setMode] = useState<AuthMode>("signin");
  const [tab, setTab] = useState<AuthMode>("signin");
  const [wipe, setWipe] = useState<"idle" | "cover" | "reveal">("idle");
  const [dir, setDir] = useState<1 | -1>(1);
  const [switches, setSwitches] = useState(0);

  const [values, setValues] = useState<AuthValues>({
    name: "",
    email: "",
    password: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<
    Partial<Record<keyof AuthValues | "form", string>>
  >({});
  const [ripples, setRipples] = useState<Ripple[]>([]);
  const [bursts, setBursts] = useState<Burst[]>([]);
  const [panelHeight, setPanelHeight] = useState<number>();
  const signup = mode === "signup";

  const panelRef = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);
  const nextId = useRef(0);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  useEffect(() => {
    const ids = timers.current;
    return () => ids.forEach((id) => window.clearTimeout(id));
  }, []);

  // Warm the cache so the first burst doesn't flash empty boxes.
  useEffect(() => {
    PIECE_POOL.forEach((src) => {
      new Image().src = `/pieces/${src}.svg`;
    });
  }, []);

  // Animate the card's height when fields appear or errors show up.
  // Never lock the window to 0px: if a measurement comes back empty the form simply keeps its natural height.
  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const measure = () => {
      const h = el.offsetHeight;
      if (h > 0) setPanelHeight(h);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const change =
    (key: keyof AuthValues) => (e: ChangeEvent<HTMLInputElement>) => {
      setValues((v) => ({ ...v, [key]: e.target.value }));
      setErrors((prev) => ({ ...prev, [key]: undefined, form: undefined }));
    };

  const validate = () => {
    const next: typeof errors = {};
    if (signup && !values.name.trim())
      next.name = "Enter the name other players will see.";
    if (!/^\S+@\S+\.\S+$/.test(values.email))
      next.email = "Enter a valid email address, like name@example.com.";
    if (values.password.length < 8)
      next.password = "Use at least 8 characters.";
    return next;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next = validate();
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await onSubmit?.(mode, values);
    } catch (error) {
      setErrors({
        form:
          error instanceof Error
            ? error.message
            : "Something went wrong. Try again in a moment.",
      });
    } finally {
      setBusy(false);
    }
  };

  const switchMode = (next: AuthMode) => {
    if (next === tab || wipe !== "idle") return;
    const half = reduced ? FADE_MS : WIPE_MS;
    setDir(next === "signup" ? 1 : -1);
    setTab(next);
    setSwitches((n) => n + 1);
    setWipe("cover");
    later(() => {
      setMode(next);
      setErrors({});
      setWipe("reveal");
    }, half);
    later(() => setWipe("idle"), half * 2);
  };

  /* ── Submit button feedback ── */

  const addRipple = (x: number, y: number, rect: DOMRect) => {
    const id = ++nextId.current;
    const size = Math.hypot(rect.width, rect.height) * 2;
    setRipples((prev) => [...prev.slice(-3), { id, x, y, size }]);
  };

  const onPress = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    addRipple(e.clientX - rect.left, e.clientY - rect.top, rect);
  };

  const onSubmitClick = (e: ReactMouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    // detail === 0 means the click came from the keyboard (Enter / Space), so there is no pointer position.
    const fromKeyboard = e.detail === 0;
    const x = fromKeyboard ? rect.left + rect.width / 2 : e.clientX;
    const y = fromKeyboard ? rect.top + rect.height / 2 : e.clientY;
    if (fromKeyboard) addRipple(rect.width / 2, rect.height / 2, rect);
    if (reduced) return;
    const id = ++nextId.current;
    setBursts((prev) => [...prev.slice(-2), makeBurst(id, x, y)]);
    later(() => setBursts((prev) => prev.filter((b) => b.id !== id)), 1900);
  };

  const contentHidden = reduced && wipe === "cover";
  const SubmitIcon = signup ? UserPlus : LogIn;

  return (
    <div className="cl-auth relative isolate grid min-h-[100dvh] w-full grid-cols-[minmax(0,1fr)] overflow-x-clip overflow-y-auto bg-[#0f0f0f] text-stone-100 lg:grid-cols-[minmax(0,1.25fr)_minmax(480px,1fr)]">
      <style>{STYLES}</style>
      <Backdrop />

      {/* ── Hero ── */}
      <section className="relative hidden flex-col justify-between px-12 pb-10 pt-7 lg:flex">
        <div className="flex items-center gap-4">
          <img
            src="chess.svg"
            alt=""
            className="h-[54px] w-[54px] rounded-2xl shadow-[0_8px_24px_-4px_rgba(249,115,22,0.65)]"
          />
          <span className="text-[1.75rem] font-bold tracking-tight">
            Chess<span className="text-orange-500">Lab</span>
          </span>
        </div>

        <Scene />

        <div className="max-w-xl">
          <h2 className="text-[clamp(2rem,2.8vw,2.6rem)] font-extrabold leading-[1.02] tracking-[-0.03em]">
            Play, analyse <span className="text-stone-300">and</span>
            <br />
            understand <span className="text-orange-500">every move.</span>
          </h2>
          <p className="mt-4 max-w-[30rem] text-base leading-snug text-stone-400">
            Review your games with Stockfish, learn from every move, and keep
            improving your play.
          </p>
          <div className="mt-5 h-[2px] w-16 rounded-full bg-orange-500" />
        </div>
      </section>

      {/* ── Auth card ── */}
      <main className="relative flex min-w-0 flex-col items-center justify-center gap-3 p-5 sm:p-8">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="flex min-h-11 w-full max-w-[440px] items-center gap-2 rounded-xl px-2 text-sm font-medium text-stone-400 transition hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400"
          >
            <ArrowLeft size={17} aria-hidden />
            Back to ChessLab home
          </button>
        )}
        <div className="cl-card-in relative w-full max-w-[440px] rounded-[28px] bg-[linear-gradient(140deg,rgba(251,146,60,0.55),rgba(255,255,255,0.1)_30%,rgba(255,255,255,0.05)_70%,rgba(251,146,60,0.22))] p-px shadow-[0_40px_80px_-30px_rgba(0,0,0,0.9),0_0_70px_-25px_rgba(249,115,22,0.3)]">
          <div className="relative rounded-[27px] bg-[radial-gradient(120%_70%_at_0%_0%,rgba(251,146,60,0.12),transparent_60%),linear-gradient(165deg,rgba(40,40,40,0.92),rgba(22,22,22,0.94))] px-6 pb-7 pt-8 backdrop-blur-xl sm:px-8 sm:pt-9">
            <div className="mb-5 flex items-center gap-3 lg:hidden">
              <img src="/chess.svg" alt="" className="h-10 w-10 rounded-xl" />
              <span className="text-lg font-bold">
                Chess<span className="text-orange-500">Lab</span>
              </span>
            </div>

            <ModeToggle tab={tab} switches={switches} onChange={switchMode} />

            {/* Height-animated window; the tiles sweep across it while the form swaps underneath. */}
            <div
              className="relative -mx-2 mt-5 overflow-hidden rounded-2xl px-2 transition-[height] duration-300 ease-out motion-reduce:transition-none"
              style={{ height: panelHeight || undefined }}
            >
              <div
                ref={panelRef}
                id="auth-panel"
                role="tabpanel"
                aria-labelledby={`tab-${mode}`}
                aria-busy={wipe !== "idle"}
                className={`flow-root transition-opacity duration-150 ${contentHidden ? "opacity-0" : "opacity-100"} ${wipe !== "idle" ? "pointer-events-none" : ""}`}
              >
                <h1 className="text-[1.9rem] font-extrabold leading-tight tracking-[-0.025em] text-white">
                  {signup ? "Create your account" : "Welcome back"}
                </h1>
                <p className="mt-1.5 text-sm leading-relaxed text-stone-400">
                  {signup
                    ? "Save your games and reviews in one place."
                    : "Sign in to pick up where you left off."}
                </p>

                <form onSubmit={submit} noValidate className="mt-6 space-y-4">
                  {signup && (
                    <Field
                      id="name"
                      label="Display name"
                      icon={User}
                      autoComplete="nickname"
                      placeholder="Magnus"
                      maxLength={80}
                      value={values.name}
                      onChange={change("name")}
                      error={errors.name}
                    />
                  )}
                  <Field
                    id="email"
                    label="Email"
                    icon={Mail}
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={values.email}
                    onChange={change("email")}
                    error={errors.email}
                  />
                  <Field
                    id="password"
                    label="Password"
                    icon={Lock}
                    type={showPassword ? "text" : "password"}
                    autoComplete={signup ? "new-password" : "current-password"}
                    placeholder={
                      signup ? "At least 8 characters" : "Your password"
                    }
                    value={values.password}
                    onChange={change("password")}
                    error={errors.password}
                    right={
                      <button
                        type="button"
                        onClick={() => setShowPassword((s) => !s)}
                        aria-label={
                          showPassword ? "Hide password" : "Show password"
                        }
                        className="rounded-md p-1 text-stone-400 transition hover:text-stone-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400"
                      >
                        {showPassword ? (
                          <Eye size={18} />
                        ) : (
                          <EyeOff size={18} />
                        )}
                      </button>
                    }
                  />

                  {(errors.form || authError) && (
                    <p
                      role="alert"
                      className="rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs leading-relaxed text-red-200"
                    >
                      {errors.form || authError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    onPointerDown={onPress}
                    onClick={onSubmitClick}
                    className="cl-btn flex h-[47px] w-full items-center justify-center rounded-full bg-gradient-to-b from-[#ffab1f] to-[#f97316] text-base font-bold text-[#1a0f05] disabled:cursor-not-allowed disabled:opacity-70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-orange-300"
                  >
                    <span className="cl-clip" aria-hidden>
                      {ripples.map((rp) => (
                        <span
                          key={rp.id}
                          className="cl-ripple"
                          style={{
                            left: rp.x - rp.size / 2,
                            top: rp.y - rp.size / 2,
                            width: rp.size,
                            height: rp.size,
                          }}
                          onAnimationEnd={() =>
                            setRipples((prev) =>
                              prev.filter((x) => x.id !== rp.id),
                            )
                          }
                        />
                      ))}
                    </span>
                    <span className="relative flex items-center gap-2.5">
                      {busy ? (
                        <Loader2
                          size={20}
                          className="animate-spin"
                          aria-hidden
                        />
                      ) : (
                        <SubmitIcon size={20} aria-hidden />
                      )}
                      {busy
                        ? signup
                          ? "Creating account…"
                          : "Signing in…"
                        : signup
                          ? "Create account"
                          : "Sign in"}
                    </span>
                  </button>
                </form>

                {onGuest && (
                  <>
                    <div className="my-3 flex items-center gap-3 text-xs text-stone-500">
                      <span className="h-px flex-1 bg-white/[0.08]" />
                      or
                      <span className="h-px flex-1 bg-white/[0.08]" />
                    </div>
                    <button
                      type="button"
                      onClick={onGuest}
                      className="flex h-[46px] w-full items-center justify-center gap-2.5 rounded-full border border-white/10 bg-white/[0.04] text-sm font-semibold text-white transition hover:bg-white/10 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400"
                    >
                      <Gamepad2 size={20} aria-hidden />
                      Play as guest
                    </button>
                  </>
                )}

                <p className="mt-5 pb-1 text-center text-[13px] leading-relaxed text-stone-400">
                  {signup ? "Already have an account?" : "New to ChessLab?"}{" "}
                  <button
                    type="button"
                    onClick={() => switchMode(signup ? "signin" : "signup")}
                    className="font-semibold text-orange-500 hover:text-orange-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400"
                  >
                    {signup ? "Sign in" : "Create an account"}
                  </button>
                </p>
              </div>

              {wipe !== "idle" && !reduced && (
                <TileWipe phase={wipe} dir={dir} />
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Burst particles render in a portal so no ancestor's overflow can clip them. */}
      {bursts.length > 0 &&
        createPortal(
          <div
            aria-hidden
            className="pointer-events-none fixed inset-0 z-[100] overflow-hidden"
          >
            {bursts.map((b) => (
              <div
                key={b.id}
                className="absolute"
                style={{ left: b.x, top: b.y }}
              >
                {b.particles.map((p) => (
                  <span key={p.id} className="cl-p" style={p.style}>
                    <span className="cl-py">
                      <img
                        className="cl-pr"
                        src={`/pieces/${p.src}.svg`}
                        alt=""
                        draggable={false}
                      />
                    </span>
                  </span>
                ))}
              </div>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
