import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { clearDetailJumpTarget, detailJumpTarget, detailScrollRoot, pickActiveSectionIndex } from "../lib/detail-scroll-spy";

/**
 * Tracks which `id` from `navDomIds` is nearest the reading line while the
 * user scrolls the place detail panel.
 */
export function useDetailReadingSpy(navDomIds: readonly string[]): string | null {
  const key = useMemo(() => navDomIds.join("\0"), [navDomIds]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const activeRef = useRef<string | null>(null);
  const rafRef = useRef(0);

  useEffect(() => {
    activeRef.current = activeId;
  }, [activeId]);

  const runSpy = useCallback(() => {
    const root = detailScrollRoot();
    if (!root || navDomIds.length === 0) return;
    const pairs = navDomIds
      .map(id => ({ id, el: document.getElementById(id) }))
      .filter((x): x is { id: string; el: HTMLElement } => x.el instanceof HTMLElement);
    if (pairs.length === 0) return;
    const jumped = detailJumpTarget(root);
    const id = pairs.some(p => p.id === jumped)
      ? jumped
      : pairs[pickActiveSectionIndex(root, pairs.map(p => p.el))]?.id;
    if (id && id !== activeRef.current) setActiveId(id);
  }, [navDomIds]);

  useEffect(() => {
    const root = detailScrollRoot();
    if (!root || navDomIds.length === 0) return;

    const pairs = navDomIds
      .map(id => ({ id, el: document.getElementById(id) }))
      .filter((x): x is { id: string; el: HTMLElement } => x.el instanceof HTMLElement);
    const first = pairs[0]?.id ?? navDomIds[0] ?? null;
    setActiveId(first);
    activeRef.current = first;

    const onScroll = () => {
      if (rafRef.current) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0;
        runSpy();
      });
    };

    runSpy();
    root.addEventListener("scroll", onScroll, { passive: true });
    const onReader = () => clearDetailJumpTarget(root);
    const readerEvents = ["wheel", "touchmove", "pointerdown", "keydown"] as const;
    // Capture, so a link's own click sets its target after this clears the last.
    readerEvents.forEach(type => root.addEventListener(type, onReader, { passive: true, capture: true }));
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(onScroll) : null;
    ro?.observe(root);

    return () => {
      root.removeEventListener("scroll", onScroll);
      readerEvents.forEach(type => root.removeEventListener(type, onReader, { capture: true }));
      ro?.disconnect();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` mirrors navDomIds identity
  }, [key, runSpy]);

  return activeId;
}
