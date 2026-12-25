import { useEffect, useState } from "react";
import { flushSync } from "react-dom";

/**
 * Scroll-spy helpers for the place detail drawer (`[data-place-detail]`).
 * Uses a reading-line marker inside the drawer, not the window viewport.
 */

export function detailScrollRoot(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-place-detail]");
}

/**
 * Open a collapsed `<details>` section (or its nearest details ancestor)
 * so hash links and reading-nav clicks land on the section body, not a
 * closed summary. Does not reopen every details on scroll-spy ticks —
 * only when navigating to that section.
 */
export function ensureDetailSectionOpen(target: Element): void {
  const details = target instanceof HTMLDetailsElement ? target : target.closest("details");
  if (details && !details.open) details.open = true;
}

/**
 * `focus` moves keyboard focus to the section's heading (or its Show/Hide
 * summary) as well, so the next Tab continues inside it. Use it for links the
 * reader follows, not for restoring a shared address on load.
 */
export function scrollDetailRootToSection(
  id: string,
  options: { behavior?: ScrollBehavior; marginFallback?: number; focus?: boolean } = {},
): boolean {
  const root = detailScrollRoot();
  const target = document.getElementById(id);
  if (!root || !target) return false;

  ensureDetailSectionOpen(target);

  const rootRect = root.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  const fallback = options.marginFallback ?? 12;
  const parsedMargin = Number.parseFloat(getComputedStyle(target).scrollMarginTop);
  const scrollMarginTop = Number.isFinite(parsedMargin) && parsedMargin > 0 ? parsedMargin : fallback;
  root.scrollTo({
    top: Math.max(0, root.scrollTop + (targetRect.top - rootRect.top) - scrollMarginTop),
    behavior: options.behavior ?? "smooth",
  });
  if (options.focus) {
    // A section that names its own title (the Overview's is a paragraph) starts
    // there; its first h3 can be a screen further down.
    const title = document.getElementById(target.getAttribute("aria-labelledby") ?? "");
    const heading = title?.closest<HTMLElement>("summary") ?? title ?? target.querySelector<HTMLElement>("summary, h2, h3, h4") ?? target;
    if (heading.tabIndex < 0) heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
  return true;
}

/**
 * Last section whose top has crossed the marker — stable while scrolling
 * long profiles inside the drawer.
 */
export function pickActiveSectionIndex(root: HTMLElement, sectionEls: HTMLElement[]): number {
  if (sectionEls.length === 0) return 0;
  const slack = 10;
  const canScroll = root.scrollHeight > root.clientHeight + slack;
  if (canScroll && root.scrollTop + root.clientHeight >= root.scrollHeight - slack) {
    return sectionEls.length - 1;
  }
  const rootRect = root.getBoundingClientRect();
  const marker = rootRect.top + Math.min(176, Math.max(96, rootRect.height * 0.24));
  for (let i = sectionEls.length - 1; i >= 0; i--) {
    const top = sectionEls[i].getBoundingClientRect().top;
    if (top <= marker + 1) return i;
  }
  return 0;
}

const FOLDED_SECTIONS = "details.place-score-details";

/**
 * Open or close every folded section. `apply` updates the parts React owns.
 * The section being read keeps its place on screen; closing one the reader is
 * part-way down brings its row back to the top.
 */
export function setAllDetailSectionsOpen(open: boolean, apply: () => void): void {
  const root = detailScrollRoot();
  if (!root) return apply();
  const blocks = [...root.querySelectorAll<HTMLElement>(`${FOLDED_SECTIONS}, .detail-doc-section, .detail-dossier-chapter`)];
  const reading = blocks[pickActiveSectionIndex(root, blocks)];
  const before = reading?.getBoundingClientRect().top ?? 0;
  root.querySelectorAll<HTMLDetailsElement>(FOLDED_SECTIONS).forEach(details => { details.open = open; });
  flushSync(apply);
  if (!reading || root.scrollTop === 0) return;
  const margin = Number.parseFloat(getComputedStyle(reading).scrollMarginTop) || 0;
  const wanted = open ? before : Math.max(before, root.getBoundingClientRect().top + margin);
  root.scrollTop += reading.getBoundingClientRect().top - wanted;
}

/**
 * Paper has nothing to press: while the page prints, every folded section is
 * open, and afterwards the ones that were closed close again.
 */
export function useDetailPrintsInFull(): boolean {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    let opened: HTMLDetailsElement[] = [];
    const before = () => {
      opened = [...(detailScrollRoot()?.querySelectorAll<HTMLDetailsElement>(`${FOLDED_SECTIONS}:not([open])`) ?? [])];
      opened.forEach(details => { details.open = true; });
      flushSync(() => setPrinting(true));
    };
    const after = () => {
      opened.forEach(details => { details.open = false; });
      opened = [];
      setPrinting(false);
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
  return printing;
}
