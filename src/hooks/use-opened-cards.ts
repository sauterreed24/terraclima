import { useCallback, useEffect, useState } from "react";

/**
 * Which cards of a long page the reader has opened. Kept for the browser tab, so Back after a reload
 * finds the page as long, and the reader as far down it, as they left it.
 */
export function useOpenedCards(page: "learn" | "collections" | "trips"): [ReadonlySet<string>, (id: string, open: boolean) => void] {
  const key = `tc-opened-${page}`;
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => {
    try {
      const saved: unknown = JSON.parse(sessionStorage.getItem(key) ?? "[]");
      return new Set(Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string") : []);
    } catch {
      return new Set();
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify([...opened]));
    } catch { /* Storage is off: the cards still open, they are only not remembered. */ }
  }, [key, opened]);
  const setOpen = useCallback((id: string, open: boolean) => setOpened(before => {
    if (before.has(id) === open) return before;
    const after = new Set(before);
    if (open) after.add(id); else after.delete(id);
    return after;
  }), []);
  return [opened, setOpen];
}
