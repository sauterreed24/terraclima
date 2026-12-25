import { memo, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useFocusTrap } from "../../hooks/use-focus-trap";
import { letterKeysOn, setLetterKeysOn } from "../../hooks/use-keyboard-shortcuts";
import { CMD_KEY_LABEL } from "../../lib/app-constants";

/**
 * Modal listing every keyboard shortcut the app supports. Triggered by
 * the global "?" shortcut, the first-run pulse, and the in-modal "Help"
 * affordance in the site menu.
 *
 * Focus trap is installed with `restoreFocus: true` so closing returns
 * the user to whatever triggered the overlay.
 */
export const ShortcutsOverlay = memo(function ShortcutsOverlay({ onClose }: { onClose: () => void }) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [letterKeys, setLetterKeys] = useState(letterKeysOn);
  const closeLabel = "Close keyboard shortcuts help";
  useFocusTrap(panelRef, true, true);
  useEffect(() => {
    closeBtnRef.current?.focus();
  }, []);
  return (
    <div className="fixed inset-0 z-[90] flex items-stretch justify-center overflow-y-auto p-4 anim-fade-in sm:items-center">
      <div
        data-shortcuts-scrim
        className="tc-modal-scrim absolute inset-0 z-0 cursor-default border-0 p-0"
        aria-hidden="true"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="kbd-shortcuts-title"
        className="relative z-10 panel my-auto max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto p-6"
      >
        <div className="flex items-center justify-between mb-3">
          <h3 id="kbd-shortcuts-title" className="font-atlas text-xl text-ice">Keyboard shortcuts</h3>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            className="btn-ghost tc-shortcuts-overlay__close !p-2 rounded-lg"
            aria-label={closeLabel}
            title={closeLabel}
          >
            <X className="w-3.5 h-3.5" aria-hidden />
          </button>
        </div>
        <div className="divider-contour mb-3" />
        <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <Kbds keys={["E"]} />        <span className="text-frost">Atlas</span>
          <Kbds keys={["T"]} />        <span className="text-frost">Trips</span>
          <Kbds keys={["C"]} />        <span className="text-frost">Collections</span>
          <Kbds keys={["L"]} />        <span className="text-frost">Learn</span>
          <Kbds keys={["/"]} />        <span className="text-frost">Atlas: focus search (on narrow screens also opens the filter sheet)</span>
          <Kbds keys={[CMD_KEY_LABEL, "K"]} /> <span className="text-frost">Atlas: focus search (also works from inside any text input)</span>
          <Kbds keys={["F"]} />        <span className="text-frost">Atlas: open filter sheet (narrow screens only)</span>
          <Kbds keys={["R"]} />        <span className="text-frost">Surprise me: open a random place from the current list</span>
          <Kbds keys={["V"]} />        <span className="text-frost">Open Compare, once you have added a place to it</span>
          <Kbds keys={["B"]} />        <span className="text-frost">Save the open place, or remove it from your saved places</span>
          <Kbds keys={["H"]} />        <span className="text-frost">Set or clear the open place as your home base. Cards and profiles then show how each place differs from it</span>
          <Kbds keys={["Esc"]} />      <span className="text-frost">Close the open panel: shortcuts, Compare, filters, menu or a place profile. In the search box, clear the text</span>
          <Kbds keys={["?"]} />        <span className="text-frost">Show or hide this list</span>
        </div>
        <label htmlFor="tc-letter-keys" className="mt-3 flex min-h-[44px] items-center gap-2 text-sm text-frost">
          <input
            id="tc-letter-keys"
            type="checkbox"
            className="h-4 w-4 shrink-0"
            checked={letterKeys}
            onChange={event => {
              setLetterKeys(event.target.checked);
              setLetterKeysOn(event.target.checked);
            }}
          />
          Use single-key shortcuts (the letters, / and ?). {CMD_KEY_LABEL}+K and Esc always work.
        </label>
        <div className="divider-contour my-3" />
        <div className="space-y-2 text-xs text-stone leading-relaxed">
          <p>
            Desktop map: scroll to zoom, drag to move, and click a numbered group to open it.
          </p>
          <p>
            Phone map: one-finger drag pans the atlas and pinch zooms by default. Tap <strong className="text-frost font-normal">Scroll page</strong> when you want browser scrolling over the map, then tap <strong className="text-frost font-normal">Use map</strong> to return to direct map control.
          </p>
          <p>
            Place profiles: tap any pin or card. Read the overview, then use On this page to jump to seasons, fit scores, climate figures, risks and sources.
          </p>
          <p>
            Share a place: open it, then use <strong className="text-frost font-normal">Copy link</strong> in the panel header. The link opens the same place for anyone you send it to.
          </p>
          <p>
            Climate layer: use the <strong className="text-frost font-normal">Climate layer</strong> control below the map to switch the Atlas and Compare between recent averages and two illustrative 2050 projections (moderate and high emissions). Place profiles always show recent averages.
          </p>
        </div>
      </div>
    </div>
  );
});

function Kbds({ keys }: { keys: string[] }) {
  return (
    <span className="inline-flex items-center gap-1">
      {keys.map(k => <kbd key={k} className="kbd">{k}</kbd>)}
    </span>
  );
}
