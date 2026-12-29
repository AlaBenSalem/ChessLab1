import { useEffect, useRef, useState } from "react";
import type { ComponentType, ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  Activity,
  ArrowRight,
  BookOpen,
  ChartNoAxesColumnIncreasing,
  Check,
  ChevronRight,
  CircleHelp,
  Cpu,
  Crown,
  History,
  Lightbulb,
  LogIn,
  Menu,
  Play,
  Puzzle,
  Settings2,
  Swords,
  Target,
  TrendingUp,
  UserPlus,
  Users,
  X,
  Zap,
} from "lucide-react";

export type LandingLaunchMode = "game" | "puzzles" | "computer" | "history" | "friend";
export type LandingAuthMode = "signin" | "signup";

interface Props {
  onStart: (mode?: LandingLaunchMode) => void;
  onAuthenticate: (
    mode: LandingAuthMode,
    afterLoginMode?: LandingLaunchMode,
  ) => void;
}

const groups = [
  {
    label: "Explore",
    items: [
      { label: "Home", icon: Crown, action: "home" },
      { label: "Play Chess", icon: Swords, action: "play" },
      { label: "Puzzles", icon: Puzzle, action: "puzzles" },
      { label: "Play with a Friend", icon: Users, action: "friend" },
      { label: "Training Lab", icon: Target, action: "training" },
    ],
  },
  {
    label: "Your progress",
    items: [
      { label: "Game Analysis", icon: Activity, action: "analysis" },
      { label: "Game History", icon: History, action: "history" },
      { label: "My Progress", icon: TrendingUp, action: "progress" },
    ],
  },
] as const;

// Palette: #ffffff #ffb300 #ff9c00 #ff7400 #000000 #ff8700 #ffc900
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Unbounded:wght@500;700;800&display=swap');
.cl-root{font-family:'Plus Jakarta Sans',ui-sans-serif,system-ui,sans-serif}
.cl-display{font-family:'Unbounded','Plus Jakarta Sans',ui-sans-serif,system-ui,sans-serif}
.cl-grad{background-image:linear-gradient(120deg,#ffc900 0%,#ffb300 25%,#ff9c00 50%,#ff8700 72%,#ff7400 100%)}
.cl-grad-text{background-image:linear-gradient(100deg,#ffc900,#ffb300 30%,#ff9c00 55%,#ff7400);-webkit-background-clip:text;background-clip:text;color:transparent}
.cl-start{box-shadow:0 18px 50px -12px rgba(255,116,0,.75),0 0 0 6px rgba(255,179,0,.18);transition:transform .25s ease,box-shadow .25s ease}
.cl-start:hover{transform:translateY(-3px) scale(1.03);box-shadow:0 26px 60px -12px rgba(255,116,0,.9),0 0 0 10px rgba(255,179,0,.22)}
.cl-start:active{transform:none}
.cl-shine{position:absolute;inset:0;background:linear-gradient(110deg,transparent 35%,rgba(255,255,255,.6) 50%,transparent 65%);transform:translateX(-120%);animation:cl-sweep 3.6s ease-in-out infinite}
@keyframes cl-sweep{0%,55%{transform:translateX(-120%)}100%{transform:translateX(120%)}}
@media(min-width:1024px){.cl-fade-left{-webkit-mask-image:linear-gradient(to right,transparent 0,#000 34%);mask-image:linear-gradient(to right,transparent 0,#000 34%)}}
@media(prefers-reduced-motion:reduce){.cl-shine{display:none}.cl-start:hover{transform:none}}
`;

function scrollToSection(id: string) {
  const behavior: ScrollBehavior = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches
    ? "auto"
    : "smooth";
  if (id === "home") {
    window.scrollTo({ top: 0, behavior });
    return;
  }
  document.getElementById(id)?.scrollIntoView({ behavior, block: "start" });
}

function Reveal({
  children,
  className = "",
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const reduceMotion = useReducedMotion() ?? false;
  return (
    <motion.div
      className={className}
      initial={reduceMotion ? false : { opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={
        reduceMotion
          ? { duration: 0 }
          : { duration: 0.48, delay, ease: "easeOut" }
      }
    >
      {children}
    </motion.div>
  );
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <a
      href="#home"
      onClick={(event) => {
        event.preventDefault();
        scrollToSection("home");
      }}
      className="group flex min-w-0 items-center gap-3 rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#ffb300]"
    >
      <span
        className={`cl-grad grid shrink-0 place-items-center overflow-hidden rounded-full shadow-[0_10px_30px_-10px_rgba(255,135,0,.9)] transition-transform duration-300 group-hover:scale-105 ${compact ? "h-10 w-10" : "h-12 w-12"}`}
      >
        <img src="/chess.svg" alt="" className="h-full w-full object-cover" />
      </span>
      <span
        className={`cl-display truncate font-extrabold leading-none tracking-[-.04em] text-white ${compact ? "text-xl" : "text-[27px]"}`}
      >
        Chess<span className="cl-grad-text">Lab</span>
      </span>
    </a>
  );
}

function NavButton({
  icon: Icon,
  label,
  active = false,
  onClick,
}: {
  icon: ComponentType<{ size?: number }>;
  label: string;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`group flex min-h-[56px] w-full items-center gap-4 rounded-2xl px-3 text-left text-[17px] font-semibold transition duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${active ? "cl-grad text-black shadow-[0_12px_30px_-14px_rgba(255,135,0,.9)]" : "text-white/80 hover:bg-white/[.07] hover:text-white"}`}
    >
      <span
        className={`grid h-10 w-10 shrink-0 place-items-center rounded-full transition ${active ? "bg-black text-[#ffc900]" : "bg-white/[.08] text-[#ffb300] group-hover:bg-[#ffb300] group-hover:text-black"}`}
      >
        <Icon size={20} />
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </button>
  );
}

function Sidebar({
  onStart,
  onAuthenticate,
  onClose,
  onNotice,
  mobile = false,
}: Props & {
  onClose?: () => void;
  onNotice: (message: string) => void;
  mobile?: boolean;
}) {
  const [active, setActive] = useState("Home");

  const choose = (action: string, label: string) => {
    setActive(label);
    onClose?.();
    onNotice("");
    if (action === "home") scrollToSection("home");
    else if (action === "play") onStart("game");
    else if (action === "puzzles") onStart("puzzles");
    else if (action === "friend") onStart("friend");
    else if (action === "history") onAuthenticate("signin", "history");
    else if (action === "progress") onAuthenticate("signin", "puzzles");
    else if (action === "analysis") {
      onNotice("Game analysis is available after you play or open a game.");
      scrollToSection("analysis");
    } else if (action === "training") {
      onNotice("The Training Lab is coming soon. Start with Tactical Puzzles.");
      scrollToSection("training");
    } else if (action === "settings")
      onNotice(
        "Account settings are available from your account menu after signing in.",
      );
    else if (action === "help")
      onNotice("Help and support pages are not available yet.");
  };

  return (
    <>
      <div className="flex items-center justify-between gap-3 px-6 pb-7 pt-7">
        <Brand />
        {mobile && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/[.08] text-white hover:bg-white hover:text-black"
          >
            <X size={20} />
          </button>
        )}
      </div>
      <nav
        aria-label="Landing page"
        className="flex-1 overflow-y-auto px-4 pb-4"
      >
        {groups.map((group) => (
          <div key={group.label} className="mb-6">
            <h2 className="mb-2 px-3 text-sm font-bold tracking-wide text-white/50">
              {group.label}
            </h2>
            <ul className="space-y-1.5">
              {group.items.map((item) => (
                <li key={item.label}>
                  <NavButton
                    icon={item.icon}
                    label={item.label}
                    active={active === item.label}
                    onClick={() => choose(item.action, item.label)}
                  />
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div className="border-t border-white/10 pt-5">
          <h2 className="mb-2 px-3 text-sm font-bold tracking-wide text-white/50">
            More
          </h2>
          <ul className="space-y-1.5">
            <li>
              <NavButton
                icon={Settings2}
                label="Settings"
                onClick={() => choose("settings", "Settings")}
              />
            </li>
            <li>
              <NavButton
                icon={CircleHelp}
                label="Help & Support"
                onClick={() => choose("help", "Help & Support")}
              />
            </li>
          </ul>
        </div>
      </nav>
      <div className="grid grid-cols-2 gap-3 border-t border-white/10 p-5">
        <button
          type="button"
          onClick={() => onAuthenticate("signin")}
          className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-2xl bg-white/[.09] px-3 text-[15px] font-bold text-white transition hover:-translate-y-0.5 hover:bg-white hover:text-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ffb300]"
        >
          <LogIn size={18} />
          Log in
        </button>
        <button
          type="button"
          onClick={() => onAuthenticate("signup")}
          className="cl-grad inline-flex min-h-[52px] items-center justify-center gap-2 rounded-2xl px-3 text-[15px] font-extrabold text-black shadow-[0_12px_28px_-12px_rgba(255,116,0,.9)] transition hover:-translate-y-0.5 hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
        >
          <UserPlus size={18} />
          Sign up
        </button>
      </div>
    </>
  );
}

function HeroVideo() {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const reduceMotion = useReducedMotion() ?? false;

  useEffect(() => {
    if (reduceMotion) videoRef.current?.pause();
    else if (videoRef.current && loaded)
      void videoRef.current.play().catch(() => undefined);
  }, [loaded, reduceMotion]);

  return (
    <div className="cl-fade-left absolute inset-y-0 right-0 w-full overflow-hidden lg:w-[76%]">
      <video
        ref={videoRef}
        className={`h-full w-full object-cover object-right transition-opacity duration-700 ${loaded ? "opacity-100" : "opacity-0"}`}
        src="/video.mp4"
        autoPlay={!reduceMotion}
        muted
        loop
        playsInline
        preload="auto"
        aria-label="ChessLab chess gameplay"
        onCanPlay={() => {
          setLoaded(true);
          setFailed(false);
        }}
        onError={() => setFailed(true)}
      />
      {!loaded && (
        <div className="absolute inset-0 grid place-items-center bg-[radial-gradient(ellipse_at_60%_45%,rgba(255,135,0,.28),transparent_60%)]">
          {failed ? (
            <div className="max-w-xs px-6 text-center">
              <span className="cl-grad mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full text-black">
                <Activity size={22} />
              </span>
              <p className="text-base font-semibold text-white">
                Chess footage is unavailable
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-white/60">
                Add the provided chess video to the public assets to show it
                here.
              </p>
            </div>
          ) : (
            <span
              className="h-9 w-9 animate-spin rounded-full border-2 border-white/15 border-t-[#ffb300]"
              aria-label="Loading chess video"
            />
          )}
        </div>
      )}
    </div>
  );
}

function Hero({ onStart }: { onStart: () => void }) {
  return (
    <section
      id="home"
      className="relative isolate flex min-h-[calc(100svh-64px)] items-center overflow-hidden bg-black lg:min-h-screen"
    >
      <HeroVideo />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-black/65 lg:bg-transparent lg:bg-gradient-to-r lg:from-black/85 lg:via-black/30 lg:to-transparent"
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black to-transparent"
      />
      <div className="relative z-10 w-full px-5 py-16 sm:px-8 lg:px-12 xl:px-16">
        <Reveal className="max-w-[720px]">
          <h1 className="cl-display text-[clamp(2.2rem,5.2vw,4.8rem)] font-extrabold leading-[1.04] tracking-[-.04em] text-white">
            Don&apos;t Just
            <br />
            Play Chess.
            <br />
            <span className="cl-grad-text">Master It.</span>
          </h1>
          <p className="mt-7 max-w-[520px] text-lg leading-8 text-white/80 sm:text-xl sm:leading-9">
            Train smarter, analyze deeper, and discover the player you&apos;re
            capable of becoming.
          </p>
          <div className="mt-10">
            <button
              type="button"
              onClick={onStart}
              className="cl-start cl-grad group relative inline-flex min-h-[72px] items-center justify-center gap-5 overflow-hidden rounded-full pl-9 pr-3 text-xl font-extrabold text-black focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-white sm:min-h-[80px] sm:pl-11 sm:text-2xl"
            >
              <span className="cl-display relative z-10 tracking-tight">
                Start Playing
              </span>
              <span className="relative z-10 grid h-14 w-14 place-items-center rounded-full bg-black text-[#ffc900] transition-transform duration-300 group-hover:translate-x-1 sm:h-[60px] sm:w-[60px]">
                <Play size={24} fill="currentColor" />
              </span>
              <span aria-hidden="true" className="cl-shine" />
            </button>
          </div>

        </Reveal>
      </div>
      <div className="absolute bottom-6 right-6 z-10 hidden items-center gap-2 rounded-full bg-black/60 px-4 py-2 text-sm font-semibold text-[#ffc900] backdrop-blur-md sm:flex">
        <span className="h-2 w-2 rounded-full bg-[#ffc900]" />
        Engine ready
      </div>
    </section>
  );
}

function SectionHeading({
  eyebrow,
  title,
  text,
}: {
  eyebrow: string;
  title: string;
  text?: string;
}) {
  return (
    <div className="max-w-2xl">
      <p className="text-sm font-bold tracking-wide text-[#ffb300]">
        {eyebrow}
      </p>
      <h2 className="cl-display mt-3 text-[clamp(1.6rem,2.8vw,2.5rem)] font-bold leading-[1.12] tracking-[-.02em] text-white">
        {title}
      </h2>
      {text && <p className="mt-4 text-base leading-7 text-white/70">{text}</p>}
    </div>
  );
}

function Training({
  onStart,
}: {
  onStart: (mode?: LandingLaunchMode) => void;
}) {
  return (
    <section
      id="training"
      className="scroll-mt-20 border-t border-white/[.055] bg-gradient-to-b from-[#000000] to-[#000000] px-5 py-16 sm:px-8 sm:py-20 lg:px-12 xl:px-16"
    >
      <div className="mx-auto grid max-w-[1380px] items-center gap-10 lg:grid-cols-2 lg:gap-16">
        <Reveal className="order-2 lg:order-1">
          <SectionHeading
            eyebrow="Train with intention"
            title="Think like a strategist."
            text="Build a practice around the parts of chess you want to understand better, then put those ideas to work on the board."
          />
          <ul className="mt-7 space-y-4">
            {[
              [
                "Tactics with a purpose",
                "Solve server-validated puzzles with hints, daily challenges, and progress tracking.",
              ],
              [
                "Choose your opponent",
                "Set a Stockfish difficulty, color, and time control for a focused game.",
              ],
              [
                "Learn from your openings",
                "Recognize opening names in games and explore the positions you actually reach.",
              ],
            ].map(([title, body]) => (
              <li key={title} className="flex gap-3">
                <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border border-[#ffc900]/15 bg-[#ffc900]/[.06] text-[#ffc900]">
                  <Check size={13} />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-white">
                    {title}
                  </span>
                  <span className="mt-1 block text-[13px] leading-6 text-white/70">
                    {body}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-8 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onStart("puzzles")}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#ffb300]/20 bg-[#ffb300]/[.07] px-4 text-sm font-semibold text-[#ffb300] transition hover:bg-[#ffb300]/[.12]"
            >
              Try a puzzle
              <Puzzle size={15} />
            </button>
            <button
              type="button"
              onClick={() => onStart("computer")}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-medium text-white/85 transition hover:text-white"
            >
              Set up a computer game
              <ChevronRight size={15} />
            </button>
          </div>
        </Reveal>
        <Reveal delay={0.08} className="order-1 lg:order-2">
          <div className="relative overflow-hidden rounded-[26px] border border-[#ffb300]/10 bg-[#000000] p-5 shadow-[0_30px_80px_-45px_rgba(0,0,0,.9)] sm:p-7">
            <div
              aria-hidden="true"
              className="absolute -right-14 -top-16 h-60 w-60 rounded-full bg-[#ffb300]/10 blur-3xl"
            />
            <div className="relative flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#ffb300]/65">
                  Practice loop
                </p>
                <p className="mt-1 text-sm font-semibold text-white">
                  Prepare · Play · Review
                </p>
              </div>
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#ffb300]/10 text-[#ffb300]">
                <Lightbulb size={18} />
              </span>
            </div>
            <div className="relative mt-6 grid grid-cols-3 gap-2 sm:gap-3">
              {[
                {
                  n: "01",
                  title: "Prepare",
                  icon: BookOpen,
                  desc: "Tactics & openings",
                },
                {
                  n: "02",
                  title: "Play",
                  icon: Swords,
                  desc: "Human or engine",
                },
                {
                  n: "03",
                  title: "Review",
                  icon: Activity,
                  desc: "Learn from moves",
                },
              ].map(({ n, title, icon: Icon, desc }, index) => (
                <div
                  key={n}
                  className="relative min-w-0 rounded-2xl border border-white/[.07] bg-[#000000]/80 p-3 sm:p-4"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-bold tabular-nums text-white/50">
                      {n}
                    </span>
                    <Icon
                      size={16}
                      className={
                        index === 2 ? "text-[#ffc900]" : "text-[#ffb300]"
                      }
                    />
                  </div>
                  <p className="mt-5 text-sm font-semibold text-white">
                    {title}
                  </p>
                  <p className="mt-1 text-[10px] leading-4 text-white/55 sm:text-xs">
                    {desc}
                  </p>
                </div>
              ))}
            </div>
            <div className="relative mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-white/[.06] bg-white/[.025] px-3 py-2.5">
              <Zap size={14} className="text-[#ff9c00]" />
              <span className="text-xs text-white/70">Set your own pace.</span>
              <span className="ml-auto text-[10px] font-medium text-white/50">
                No rating promises
              </span>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

function Analysis({ onStart }: { onStart: () => void }) {
  const points = [73, 68, 78, 57, 62, 38, 49, 31, 43, 24, 35, 17];
  const path = points
    .map((y, i) => `${i ? "L" : "M"}${i * (100 / (points.length - 1))},${y}`)
    .join(" ");
  return (
    <section
      id="analysis"
      className="scroll-mt-20 border-t border-white/[.055] px-5 py-16 sm:px-8 sm:py-20 lg:px-12 xl:px-16"
    >
      <div className="mx-auto max-w-[1380px]">
        <Reveal>
          <SectionHeading
            eyebrow="See the game more clearly"
            title="Understand every move."
            text="Go beyond the final result. ChessLab's review traces the evaluation, highlights meaningful moments, and gives you a line to explore."
          />
        </Reveal>
        <div className="mt-9 grid items-stretch gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(260px,.7fr)]">
          <Reveal>
            <div className="h-full min-w-0 rounded-2xl border border-white/[.075] bg-[#000000] p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[.16em] text-white/55">
                    Example review illustration
                  </p>
                  <p className="mt-1 text-sm font-semibold text-white">
                    Evaluation through the game
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#ffc900]/10 bg-[#ffc900]/[.045] px-2.5 py-1.5 text-[10px] font-semibold text-[#ffc900]">
                  <Activity size={12} />
                  White advantage
                </span>
              </div>
              <div className="relative mt-5 h-40 overflow-hidden rounded-xl border border-white/[.06] bg-[#000000] p-2 sm:h-52 sm:p-4">
                <div className="absolute inset-x-3 top-1/2 border-t border-dashed border-white/10 sm:inset-x-4" />
                <div className="absolute inset-x-3 top-3 flex justify-between text-[9px] uppercase tracking-wider text-white/50 sm:inset-x-4">
                  <span>White</span>
                  <span>Black</span>
                </div>
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="h-full w-full overflow-visible"
                  aria-label="Illustrative evaluation graph"
                >
                  <defs>
                    <linearGradient id="landing-eval-line" x1="0" x2="1">
                      <stop offset="0" stopColor="#ffc900" />
                      <stop offset="1" stopColor="#ff7400" />
                    </linearGradient>
                    <linearGradient
                      id="landing-eval-fill"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop offset="0" stopColor="#ffc900" stopOpacity=".16" />
                      <stop offset="1" stopColor="#ffc900" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path
                    d={`${path} L100,100 L0,100 Z`}
                    fill="url(#landing-eval-fill)"
                  />
                  <path
                    d={path}
                    fill="none"
                    stroke="url(#landing-eval-line)"
                    strokeWidth="1.8"
                    vectorEffect="non-scaling-stroke"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {[3, 7, 10].map((i) => (
                    <circle
                      key={i}
                      cx={i * (100 / (points.length - 1))}
                      cy={points[i]}
                      r="2.2"
                      fill={i === 10 ? "#ff7400" : "#ffffff"}
                      stroke="#000000"
                      strokeWidth="1"
                      vectorEffect="non-scaling-stroke"
                    />
                  ))}
                </svg>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2 text-[10px] font-medium text-white/70">
                <span className="rounded-md bg-[#ffb300]/10 px-2 py-1 text-[#ffb300]">
                  Brilliant
                </span>
                <span className="rounded-md bg-[#ffc900]/10 px-2 py-1 text-[#ffc900]">
                  Best
                </span>
                <span className="rounded-md bg-[#ff8700]/10 px-2 py-1 text-[#ff8700]">
                  Inaccuracy
                </span>
                <span className="rounded-md bg-[#ff7400]/10 px-2 py-1 text-[#ff7400]">
                  Blunder
                </span>
                <span className="ml-auto text-white/50">
                  Illustrative, not player data
                </span>
              </div>
            </div>
          </Reveal>
          <Reveal delay={0.06}>
            <div className="flex h-full flex-col rounded-2xl border border-white/[.075] bg-gradient-to-br from-[#ffb300]/[.055] to-[#ff9c00]/[.025] p-5 sm:p-6">
              <div className="grid h-10 w-10 place-items-center rounded-xl border border-[#ffb300]/10 bg-[#ffb300]/[.07] text-[#ffb300]">
                <Cpu size={18} />
              </div>
              <h3 className="cl-display mt-5 text-lg font-semibold text-white">
                A useful first look. A deeper review when you&apos;re ready.
              </h3>
              <p className="mt-2 text-[13px] leading-6 text-white/70">
                Quick summaries appear after completed games. Open Game Review
                to step through moves, compare continuations, and follow the
                evaluation on the shared board.
              </p>
              <ul className="mt-5 space-y-2.5 text-xs text-white/85">
                <li className="flex items-center gap-2">
                  <Check size={14} className="text-[#ffc900]" />
                  Move classifications and accuracy
                </li>
                <li className="flex items-center gap-2">
                  <Check size={14} className="text-[#ffc900]" />
                  Best-move recommendations
                </li>
                <li className="flex items-center gap-2">
                  <Check size={14} className="text-[#ffc900]" />
                  An evaluation graph you can navigate
                </li>
              </ul>
              <button
                type="button"
                onClick={onStart}
                className="mt-auto inline-flex min-h-11 items-center gap-2 self-start pt-6 text-sm font-semibold text-[#ffb300] transition hover:text-white"
              >
                Play a game to begin
                <ArrowRight size={15} />
              </button>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

function Progress({ onAuthenticate }: { onAuthenticate: () => void }) {
  return (
    <section
      id="progress"
      className="scroll-mt-20 border-t border-white/[.055] bg-[#000000] px-5 py-16 sm:px-8 sm:py-20 lg:px-12 xl:px-16"
    >
      <div className="mx-auto grid max-w-[1380px] items-center gap-8 lg:grid-cols-[.85fr_1.15fr]">
        <Reveal>
          <SectionHeading
            eyebrow="A journey that is yours"
            title="Progress with context."
            text="Your ratings, game history, and puzzle results belong to your account. ChessLab shows your own progress after you sign in—never made-up sample stats."
          />
        </Reveal>
        <Reveal delay={0.08}>
          <div className="rounded-2xl border border-white/[.075] bg-[#000000] p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-white/85">
                  Your chess profile
                </p>
                <p className="mt-1 text-xs text-white/55">
                  Personal stats are shown after sign-in.
                </p>
              </div>
              <span className="grid h-10 w-10 place-items-center rounded-xl border border-[#ff9c00]/10 bg-[#ff9c00]/[.06] text-[#ff9c00]">
                <ChartNoAxesColumnIncreasing size={18} />
              </span>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="col-span-2 flex min-h-[114px] items-center rounded-xl border border-dashed border-white/10 px-4 sm:col-span-2">
                <div>
                  <p className="text-xs font-semibold text-white/85">
                    No numbers guessed
                  </p>
                  <p className="mt-1.5 text-[11px] leading-5 text-white/55">
                    Play and save games to see your Computer ELO, results, and
                    review accuracy here.
                  </p>
                </div>
              </div>
              <div className="rounded-xl border border-white/[.055] bg-white/[.02] p-3">
                <p className="text-[10px] uppercase tracking-wider text-white/50">
                  Games
                </p>
                <p className="mt-2 text-xs font-medium text-white/70">
                  Your history
                </p>
              </div>
              <div className="rounded-xl border border-white/[.055] bg-white/[.02] p-3">
                <p className="text-[10px] uppercase tracking-wider text-white/50">
                  Puzzles
                </p>
                <p className="mt-2 text-xs font-medium text-white/70">
                  Your progress
                </p>
              </div>
            </div>
            <div className="mt-4 flex flex-col justify-between gap-3 border-t border-white/[.06] pt-4 min-[480px]:flex-row min-[480px]:items-center">
              <p className="text-xs leading-5 text-white/55">
                Sign in to keep your progress with you.
              </p>
              <button
                type="button"
                onClick={onAuthenticate}
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-white/10 px-3 text-xs font-semibold text-white/85 transition hover:border-[#ffb300]/25 hover:bg-white/[.04]"
              >
                Create your free account
                <ArrowRight size={13} />
              </button>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export function LandingPage({ onStart, onAuthenticate }: Props) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const drawerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!drawerOpen) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrawerOpen(false);
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [drawerOpen]);

  return (
    <div className="cl-root min-h-screen bg-black text-white selection:bg-[#ffb300]/40 selection:text-white">
      <style>{CSS}</style>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[288px] flex-col border-r border-white/10 bg-gradient-to-b from-[#ff9c00]/15 via-black to-black lg:flex">
        <Sidebar
          onStart={onStart}
          onAuthenticate={onAuthenticate}
          onNotice={setNotice}
        />
      </aside>

      <header className="sticky top-0 z-30 flex min-h-[64px] items-center justify-between gap-3 border-b border-white/10 bg-black/90 px-4 backdrop-blur-xl lg:hidden">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open navigation"
          aria-expanded={drawerOpen}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/[.08] text-white hover:bg-white hover:text-black"
        >
          <Menu size={20} />
        </button>
        <Brand compact />
        <button
          type="button"
          onClick={() => onAuthenticate("signin")}
          className="cl-grad inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-extrabold text-black"
        >
          <LogIn size={16} />
          Log in
        </button>
      </header>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="presentation">
          <div
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
            onMouseDown={() => setDrawerOpen(false)}
          />
          <aside
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="ChessLab navigation"
            className="cl-root relative flex h-full w-[min(88vw,320px)] flex-col border-r border-white/10 bg-gradient-to-b from-[#ff9c00]/15 via-black to-black shadow-2xl"
          >
            <Sidebar
              onStart={onStart}
              onAuthenticate={onAuthenticate}
              onNotice={setNotice}
              mobile
              onClose={() => setDrawerOpen(false)}
            />
          </aside>
        </div>
      )}

      <main className="min-w-0 overflow-x-clip lg:ml-[288px]">
        <Hero onStart={() => onStart("game")} />
        <Training onStart={onStart} />
        <Analysis onStart={() => onStart("game")} />
        <Progress onAuthenticate={() => onAuthenticate("signup")} />
        <section className="px-5 py-16 sm:px-8 lg:px-12 lg:py-20 xl:px-16">
          <Reveal className="cl-grad mx-auto max-w-[1380px] overflow-hidden rounded-[32px] p-8 text-black sm:p-12 lg:p-16">
            <div className="flex flex-col justify-between gap-8 md:flex-row md:items-center">
              <div className="max-w-2xl">
                <h2 className="cl-display text-[clamp(1.8rem,3.6vw,3.2rem)] font-extrabold leading-[1.08] tracking-[-.03em]">
                  Your next great move starts here.
                </h2>
                <p className="mt-4 max-w-xl text-base font-medium leading-7 text-black/75">
                  Start with a game, take on a puzzle, and build from what each
                  position teaches you.
                </p>
              </div>
              <div className="flex flex-col gap-3 min-[420px]:flex-row md:flex-col lg:flex-row">
                <button
                  type="button"
                  onClick={() => onStart("game")}
                  className="inline-flex min-h-[60px] items-center justify-center gap-3 rounded-full bg-black px-8 text-lg font-extrabold text-white transition hover:-translate-y-0.5 hover:bg-white hover:text-black"
                >
                  Start Playing
                  <Play size={18} fill="currentColor" />
                </button>
                <button
                  type="button"
                  onClick={() => onAuthenticate("signup")}
                  className="inline-flex min-h-[60px] items-center justify-center rounded-full bg-white/35 px-7 text-base font-bold text-black transition hover:bg-white"
                >
                  Create Free Account
                </button>
              </div>
            </div>
          </Reveal>
        </section>
        <footer className="flex flex-col gap-3 border-t border-white/10 px-5 py-8 sm:px-8 lg:px-12 xl:px-16">
          <Brand compact />
        </footer>
      </main>
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-4 right-4 z-[60] mx-auto max-w-lg rounded-2xl border border-[#ffb300]/30 bg-black/95 px-5 py-4 text-sm leading-relaxed text-white shadow-xl backdrop-blur-lg sm:bottom-6 sm:right-6 sm:left-auto sm:mx-0 sm:text-base"
        >
          {notice}
        </div>
      )}
    </div>
  );
}
