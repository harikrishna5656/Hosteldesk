import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Triggers a brief skeleton transition state whenever sections, filters,
 * views, or routes change so content transitions smoothly with lazy skeletons.
 */
export function useSectionTransition(durationMs = 200) {
  const [isTransitioning, setIsTransitioning] = useState(false);
  const timerRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const triggerTransition = useCallback(
    (customDurationMs?: number) => {
      if (typeof window === "undefined") return;
      clearTimer();
      setIsTransitioning(true);
      timerRef.current = window.setTimeout(() => {
        setIsTransitioning(false);
        timerRef.current = null;
      }, customDurationMs ?? durationMs);
    },
    [clearTimer, durationMs]
  );

  useEffect(() => clearTimer, [clearTimer]);

  return { isTransitioning, triggerTransition };
}
