import { useEffect, useRef, useState } from 'react';
import { haptic } from '../../lib/haptic';
import { getFeedbackEvent } from './feedback';

interface Watched {
  message: string;
  selected: string | null;
  pending: boolean;
}

/**
 * Turns puzzle state changes into haptics. Returns a counter that goes up each
 * time a puzzle is solved, so the UI can celebrate. Reads state only; the
 * puzzle logic is untouched.
 */
export function usePuzzleFx({ message, selected, pending }: Watched): number {
  const [celebrations, setCelebrations] = useState(0);
  const previous = useRef<Watched>({ message, selected, pending });

  useEffect(() => {
    const before = previous.current;
    if (selected && selected !== before.selected) haptic('select'); // picked up a piece
    if (pending && !before.pending) haptic('drop');                 // move sent for checking
    if (message !== before.message) {
      const event = getFeedbackEvent(message);
      if (event) haptic(event);
      if (event === 'solved') setCelebrations(count => count + 1);
    }
    previous.current = { message, selected, pending };
  }, [message, selected, pending]);

  return celebrations;
}
