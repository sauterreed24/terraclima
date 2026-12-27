import type { MouseEvent } from "react";
import { prefersReducedMotion } from "./device-profile";

/**
 * Click handler for "jump to a section" links. Following the `#id` address
 * would add a history entry the app knows nothing about, and then Back only
 * undoes the jump (or reopens Compare). Opening in a new tab still works.
 */
export function jumpToSection(event: MouseEvent<HTMLAnchorElement>): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const target = document.getElementById(event.currentTarget.hash.slice(1));
  if (!target) return;
  event.preventDefault();
  revealSection(target);
}

/** A card that is folded (Learn on a phone) opens for whoever was sent to it. */
export function unfold(target: HTMLElement): void {
  target.querySelector<HTMLButtonElement>('[data-unfold][aria-expanded="false"]')?.click();
}

/** Bring a section to the top and move focus there, so Tab and a screen reader go on from it. */
export function revealSection(target: HTMLElement): void {
  unfold(target);
  if (!target.hasAttribute("tabindex")) target.tabIndex = -1;
  target.focus({ preventScroll: true });
  target.scrollIntoView?.({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
}
