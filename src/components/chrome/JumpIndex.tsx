import { useEffect } from "react";
import { useMediaQuery } from "../../hooks/use-media-query";
import { jumpToSection } from "../../lib/jump-to-section";

export interface JumpGroup {
  heading?: string;
  items: readonly { id: string; label: string }[];
}

/** Links to every card of a long page. Open on wide screens; one line to open on a phone. */
export function JumpIndex({ title, groups }: { title: string; groups: readonly JumpGroup[] }) {
  const wide = useMediaQuery("(min-width: 768px)");
  // A link opened in a new tab: its card did not exist when the browser looked for it.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (groups.some(({ items }) => items.some(item => item.id === id))) document.getElementById(id)?.scrollIntoView?.();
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
                    <a href={`#${item.id}`} onClick={jumpToSection}>{item.label}</a>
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
