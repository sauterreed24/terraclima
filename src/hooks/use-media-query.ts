import { useEffect, useState } from "react";

/** Room for the long pages in full. A phone is not, held upright or sideways, so turning it folds and unfolds nothing. */
export const ROOMY_SCREEN = "(min-width: 768px) and (min-height: 481px)";

/** Client-only; first paint uses `window.matchMedia` when available. */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia(query).matches : false,
  );

  useEffect(() => {
    const mq = window.matchMedia(query);
    const sync = () => setMatches(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, [query]);

  return matches;
}
