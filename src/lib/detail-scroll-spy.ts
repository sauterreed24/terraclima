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
  root.dataset.jumpTarget = id;

  const rootRect = root.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  const fallback = options.marginFallback ?? 12;
  const parsedMargin = Number.parseFloat(getComputedStyle(target).scrollMarginTop);
  const scrollMarginTop = Number.isFinite(parsedMargin) && parsedMargin > 0 ? parsedMargin : fallback;
  root.scrollTo({
    top: Math.max(0, root.scrollTop + (targetRect.top - rootRect.top) - scrollMarginTop),
    behavior: options.behavior ?? "smooth",
  });
  // Already as far down as it goes: nothing scrolls, but the nav still moves on.
  root.dispatchEvent(new Event("scroll"));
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

function readingLine(root: HTMLElement): number {
  const rect = root.getBoundingClientRect();
  return rect.top + Math.min(176, Math.max(96, rect.height * 0.24));
}

/**
 * The section a link last went to. Near the end of the profile it cannot
 * reach the top of the panel, so the reading line alone would name another.
 * It holds until the reader scrolls, clicks or presses a key.
 */
export function detailJumpTarget(root: HTMLElement): string | undefined {
  return root.dataset.jumpTarget;
}

export function clearDetailJumpTarget(root: HTMLElement): void {
  delete root.dataset.jumpTarget;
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
  const marker = readingLine(root);
  for (let i = sectionEls.length - 1; i >= 0; i--) {
    const top = sectionEls[i].getBoundingClientRect().top;
    if (top <= marker + 1) return i;
  }
  return 0;
}

/** Every part of the profile that opens and closes with an attribute. */
const FOLDS = "details, .detail-dossier-chapter";

/** The text on the reading line, or the nearest text to it. */
function elementAtReadingLine(root: HTMLElement): Element | null {
  const column = root.querySelector(".detail-doc-section")?.getBoundingClientRect();
  if (!column || !document.elementFromPoint) return null;
  const x = column.left + column.width / 2;
  const line = readingLine(root);
  for (const offset of [0, 16, -16, 40, -40, 72, 110, 160]) {
    const el = document.elementFromPoint(x, line + offset);
    // Skip a gap between sections: what surrounds it changes height.
    if (el?.closest(`.detail-doc-section, ${FOLDS}`) && !el.querySelector(FOLDS)) return el;
  }
  return null;
}

/**
 * Open or close everything in the profile that folds. `apply` updates the
 * parts React owns. What is on the reading line stays where it is; if it was
 * just folded away, its row comes to the top instead.
 */
export function setAllDetailSectionsOpen(open: boolean, apply: () => void): void {
  const root = detailScrollRoot();
  if (!root) return apply();
  const line = root.scrollTop > 0 ? elementAtReadingLine(root) : null;
  const lineTop = line?.getBoundingClientRect().top ?? 0;
  const fold = line?.closest(FOLDS);
  const foldTop = fold?.getBoundingClientRect().top ?? 0;
  root.querySelectorAll("details").forEach(details => { details.open = open; });
  flushSync(apply);
  // Browsers still report a box for text inside a closed <details>.
  const closed = line?.closest("details:not([open])");
  if (line?.isConnected && (!closed || line.closest("summary")?.parentElement === closed)) {
    root.scrollTop += line.getBoundingClientRect().top - lineTop;
  } else if (fold) {
    const top = root.getBoundingClientRect().top + (Number.parseFloat(getComputedStyle(fold).scrollMarginTop) || 112);
    root.scrollTop += fold.getBoundingClientRect().top - Math.max(foldTop, top);
  }
}

const STILL_FOLDED = 'details:not([open]), .detail-dossier-chapter:not([data-open]), .tc-evidence-summary__toggle[aria-expanded="false"]';

/** Whether anything in the profile is still folded, however it got that way. */
export function useAnyDetailFolded(): boolean {
  const [folded, setFolded] = useState(true);
  useEffect(() => {
    const root = detailScrollRoot();
    if (!root) return;
    const sync = () => setFolded(root.querySelector(STILL_FOLDED) !== null);
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["open", "data-open", "aria-expanded"] });
    return () => observer.disconnect();
  }, []);
  return folded;
}

/**
 * Paper has nothing to press: while the page prints, everything that folds is
 * open, and afterwards the parts that were closed close again.
 */
export function useDetailPrintsInFull(): boolean {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    let opened: HTMLDetailsElement[] = [];
    const before = () => {
      opened = [...(detailScrollRoot()?.querySelectorAll<HTMLDetailsElement>("details:not([open])") ?? [])];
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
