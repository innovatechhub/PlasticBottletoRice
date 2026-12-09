import { useEffect, useRef, useState } from "react";
import { motionAllowed } from "../utils/motion";

// The resident's balance as a bowl that fills with rice. Full means there is
// enough to redeem; `label` and `valueText` say the same thing to screen readers.
// With `pour`, the bowl starts empty and fills to its level once it is on screen.
export default function RiceBowl({ percent, full, label, valueText, pour = false }) {
  const level = Math.min(100, Math.max(0, percent));
  const [shown, setShown] = useState(pour ? 0 : level);
  // The heap rises when it is poured, or when the balance first reaches enough while
  // Home is open; a bowl that was already full on arrival just shows it.
  const fullAtMount = useRef(full);
  const heapRises = pour || (full && !fullAtMount.current);

  // Steam loops only while the bowl is on screen.
  const bowlRef = useRef(null);
  const [onScreen, setOnScreen] = useState(true);
  useEffect(() => {
    const bowl = bowlRef.current;
    if (!bowl || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting));
    observer.observe(bowl);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (shown === level) return undefined;
    if (!motionAllowed()) {
      setShown(level);
      return undefined;
    }
    // Two frames so the empty bowl is painted before the rice starts to rise.
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setShown(level));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
    // Only the target level starts a fill; `shown` follows it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level]);

  return (
    <div
      ref={bowlRef}
      className={`eco-bowl${pour ? " eco-bowl--pour" : ""}${onScreen ? "" : " is-paused"}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(level)}
      aria-valuetext={valueText}
      aria-label={label}
    >
      {/* Warm rice steams: three soft wisps rising on a loop. */}
      {level > 0 ? (
        <span className="eco-steam" aria-hidden="true">
          {[0, 1, 2].map((wisp) => (
            <svg key={wisp} className="eco-steam__wisp" viewBox="0 0 16 56">
              <path d="M8 54c-6-7 6-12 0-19s6-12 0-19 4-9 0-14" />
            </svg>
          ))}
        </span>
      ) : null}
      {full ? <span className={`eco-bowl__heap eco-rice${heapRises ? " eco-bowl__heap--rise" : ""}`} /> : null}
      <span className="eco-bowl__body">
        {/* Full height, moved down by what is missing: rice rises without stretching its grains. */}
        <span className="eco-bowl__fill eco-rice" style={{ transform: `translateY(${100 - shown}%)` }} />
      </span>
      <span className="eco-bowl__foot" />
    </div>
  );
}
