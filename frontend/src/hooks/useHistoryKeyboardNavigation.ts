import { useEffect } from "react";

interface Options {
  previousMove: () => void;
  nextMove: () => void;
  firstMove: () => void;
  lastMove: () => void;
  enabled?: boolean;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  );
}

/** Arrow keys / Home / End step through the game, unless the user is typing or using a shortcut. */
export function useHistoryKeyboardNavigation({
  previousMove,
  nextMove,
  firstMove,
  lastMove,
  enabled = true,
}: Options) {
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // Leave browser shortcuts (Alt+Left = back, Cmd+Left, ...) and form controls alone.
      if (event.altKey || event.ctrlKey || event.metaKey || isEditableTarget(event.target)) return;

      let navigate: (() => void) | null = null;
      switch (event.key) {
        case "ArrowLeft":
          navigate = previousMove;
          break;
        case "ArrowRight":
          navigate = nextMove;
          break;
        case "ArrowUp":
        case "Home":
          navigate = firstMove;
          break;
        case "ArrowDown":
        case "End":
          navigate = lastMove;
          break;
        default:
          break;
      }
      if (!navigate) return;

      event.preventDefault();
      navigate();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previousMove, nextMove, firstMove, lastMove, enabled]);
}
