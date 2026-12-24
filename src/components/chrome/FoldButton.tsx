interface Props {
  expanded: boolean;
  onToggle: () => void;
  /** Id of the list it opens. */
  controls: string;
  /** "stops", "places". */
  noun: string;
  count: number;
  /** Tells the button apart from its neighbors: "stops of Sky Islands". */
  of: string;
  className?: string;
}

/** "Show all 25 places" / "Show fewer". Folding a long list keeps the button, and so the reader, on screen. */
export function FoldButton({ expanded, onToggle, controls, noun, count, of, className = "" }: Props) {
  return (
    <button
      type="button"
      className={`${className} btn-ghost !text-xs`}
      aria-expanded={expanded}
      aria-controls={controls}
      aria-label={expanded ? `Show fewer ${of}` : `Show all ${count} ${of}`}
      onClick={event => {
        const button = event.currentTarget;
        onToggle();
        if (expanded) requestAnimationFrame(() => {
          const { top, bottom } = button.getBoundingClientRect();
          if (top < 0 || bottom > window.innerHeight) button.scrollIntoView?.({ block: "center" });
        });
      }}
    >
      {expanded ? "Show fewer" : `Show all ${count} ${noun}`}
    </button>
  );
}
