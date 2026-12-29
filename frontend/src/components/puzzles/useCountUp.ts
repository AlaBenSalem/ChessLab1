import { useEffect, useRef, useState } from 'react';
import { areEffectsEnabled } from '../../lib/haptic';
import { prefersReducedMotion } from './fx';

/** Eases a number toward its target. Holds the last value while target is null. */
export function useCountUp(target: number | null | undefined, duration = 520): number {
  const [value, setValue] = useState(target ?? 0);
  const current = useRef(target ?? 0);

  useEffect(() => {
    if (target == null) return;
    if (prefersReducedMotion() || !areEffectsEnabled()) {
      current.current = target;
      setValue(target);
      return;
    }
    const from = current.current;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const next = Math.round(from + (target - from) * (1 - Math.pow(1 - t, 3)));
      current.current = next;
      setValue(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return value;
}
