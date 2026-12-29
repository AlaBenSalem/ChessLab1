
import { useSyncExternalStore } from "react";

export type HapticKind =
  | "select"
  | "tap"
  | "drop"
  | "success"
  | "warning"
  | "error"
  | "solved";

/** A named kind, raw milliseconds, or a vibrate/pause/vibrate... pattern in ms. */
export type HapticInput = HapticKind | number | number[];

/** What a bare haptic() does, same as the original helper. */
const DEFAULT_MS = 8;

/** Numbers alternate vibrate / pause in milliseconds. */
const PATTERNS: Record<HapticKind, number | number[]> = {
  select: 5,
  tap: 9,
  drop: 14,
  success: [12, 36, 20],
  warning: [18, 40, 18],
  error: [26, 44, 26, 44, 48],
  solved: [14, 40, 14, 40, 22, 60, 44],
};

const STORAGE_KEY = "chesslab:effects";
const listeners = new Set<() => void>();

function readStored(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

let enabled = readStored();

export function areEffectsEnabled(): boolean {
  return enabled;
}

export function setEffectsEnabled(next: boolean): void {
  enabled = next;
  try {
    localStorage.setItem(STORAGE_KEY, next ? "on" : "off");
  } catch {
    /* storage unavailable (private mode) - keep the in-memory value */
  }
  listeners.forEach((listener) => listener());
}

/** React binding so toggles and effects stay in sync. */
export function useEffectsEnabled(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    areEffectsEnabled,
    () => true,
  );
}

export function haptic(input: HapticInput = DEFAULT_MS): void {
  if (!enabled) return;
  try {
    if (typeof navigator === "undefined") return;
    const named = typeof input === "string";
    const pattern = named ? PATTERNS[input] : input;

    if (typeof navigator.vibrate === "function") {
      navigator.vibrate(pattern);
      return;
    }
    // iOS fallback only for named kinds; legacy numeric calls keep their old
    // "silent on iOS" behaviour. Drop the `named &&` to tick for those as well.
    if (named && isAppleTouchDevice()) tickIOS(pattern);
  } catch {
    /* vibration is a nicety, never let it break the app */
  }
}

function isAppleTouchDevice(): boolean {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

let iosSwitch: HTMLLabelElement | null = null;

/**
 * iOS has no Vibration API, but toggling a native switch input produces a light
 * tick. The first tick fires inside the user's gesture; later ticks of a pattern
 * are scheduled with timers and may be dropped by iOS. Best effort only.
 */
function tickIOS(pattern: number | number[]): void {
  if (!iosSwitch?.isConnected) {
    const label = document.createElement("label");
    label.setAttribute("aria-hidden", "true");
    label.style.cssText =
      "position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    input.tabIndex = -1;
    label.appendChild(input);
    document.body.appendChild(label);
    iosSwitch = label;
  }
  const label = iosSwitch;
  const offsets: number[] = [0];
  if (Array.isArray(pattern)) {
    let time = 0;
    for (let i = 0; i + 1 < pattern.length; i += 2) {
      time += (pattern[i] ?? 0) + (pattern[i + 1] ?? 0);
      offsets.push(time);
    }
  }
  offsets.slice(0, 4).forEach((offset) => {
    if (offset === 0) label.click();
    else window.setTimeout(() => label.click(), offset);
  });
}
