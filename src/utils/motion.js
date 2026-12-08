import { useEffect, useRef, useState } from "react";

// True when the browser can animate and the person hasn't asked for less motion.
// Without matchMedia or requestAnimationFrame (old browsers, tests) values show at once.
export function motionAllowed() {
  if (typeof window === "undefined" || !window.matchMedia || !window.requestAnimationFrame) {
    return false;
  }
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// Fast start, long settle: the same curve the CSS uses (cubic-bezier(0.16, 1, 0.3, 1)).
export const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));

// A number that counts toward `target`: from `from` on first render, then from
// whatever is on screen whenever `target` changes (so an interrupted count continues).
export function useCountUp(target, { from = target, duration = 700 } = {}) {
  const [value, setValue] = useState(() => (motionAllowed() ? from : target));
  const shownRef = useRef(value);

  useEffect(() => {
    const start = shownRef.current;
    if (start === target || !motionAllowed()) {
      shownRef.current = target;
      setValue(target);
      return undefined;
    }
    let frame = 0;
    const startedAt = performance.now();
    const tick = (now) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      const next = start + (target - start) * easeOutExpo(progress);
      shownRef.current = next;
      setValue(next);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return value;
}
