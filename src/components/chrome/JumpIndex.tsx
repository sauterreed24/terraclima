import { useEffect, type MouseEvent } from "react";
import { ROOMY_SCREEN, useMediaQuery } from "../../hooks/use-media-query";
import { jumpToSection, revealSection, unfold } from "../../lib/jump-to-section";

export interface JumpGroup {
  heading?: string;
  items: readonly { id: string; label: string }[];
}

/** Jump, and name the card in the address without a history entry, so a copied link opens there. */
function jumpAndName(event: MouseEvent<HTMLAnchorElement>): void {
  jumpToSection(event);
  if (event.defaultPrevented) window.history.replaceState(window.history.state, "", event.currentTarget.hash);
}

/** Links to every card of a long page. Open on wide screens; one line to open on a phone. */
export function JumpIndex({ title, groups }: { title: string; groups: readonly JumpGroup[] }) {
  const wide = useMediaQuery(ROOMY_SCREEN);
  // The address can change while the page is open (Back after a reload, an edited address). The browser or the
  // app then sets the scroll position and the focus; only the fold is left to open.
  useEffect(() => {
    const onAddress = () => {
      const card = document.getElementById(window.location.hash.slice(1));
      if (card) unfold(card);
    };
    // "hashchange" alone misses Back from a place, which changes the rest of the address too.
    for (const event of ["hashchange", "popstate"]) window.addEventListener(event, onAddress);
    return () => { for (const event of ["hashchange", "popstate"]) window.removeEventListener(event, onAddress); };
  }, []);
  // A link opened in a new tab: its card did not exist when the browser looked for it.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    const card = groups.some(({ items }) => items.some(item => item.id === id)) && document.getElementById(id);
    if (!card) return;
    // Next frame: on Back, both the app and the browser set the scroll position after this effect.
    const frame = requestAnimationFrame(() => revealSection(card));
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);
  return (
    <nav aria-label={title}>
      <details className="panel jump-index" open={wide}>
        <summary>{title}</summary>
        <div className="jump-index__groups">
          {groups.map(({ heading, items }) => (
            <div key={heading ?? "all"} className="jump-index__group">
              {heading ? <p>{heading}</p> : null}
              <ul aria-label={heading}>
                {items.map(item => (
                  <li key={item.id}>
                    <a href={`#${item.id}`} onClick={jumpAndName}>{item.label}</a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </details>
    </nav>
  );
}
