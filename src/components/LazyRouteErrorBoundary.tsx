import { Component, type ErrorInfo, type ReactNode } from "react";
import { isChunkLoadError } from "../lib/chunk-load-error";
import { renewFailedViews } from "../lib/lazy-view";

interface Props {
  children: ReactNode;
  /** Short label for the route (e.g. "Climate Trips"). */
  routeLabel?: string;
  /** A panel inside a page, not a whole view: the retry button does not take focus. */
  inline?: boolean;
  /** Render nothing on error (another boundary on screen already says the same). */
  silent?: boolean;
  /**
   * For a view that opens over the page (a profile, Compare): the message opens
   * over the page too, with a Close button, instead of below everything else.
   */
  onClose?: () => void;
}

interface State {
  err: Error | null;
  chunkError: boolean;
}

/**
 * Route-scoped error boundary for lazy-loaded views. Surfaces chunk-load
 * recovery when a dynamic import fails; rethrows non-chunk errors to the
 * outer shell boundary.
 */
export class LazyRouteErrorBoundary extends Component<Props, State> {
  state: State = { err: null, chunkError: false };

  static getDerivedStateFromError(err: Error): State {
    return { err, chunkError: isChunkLoadError(err) };
  }

  componentDidCatch(err: Error, info: ErrorInfo) {
    renewFailedViews();
    if (import.meta.env.DEV) {
      console.error("[Terraclima lazy route]", err, info.componentStack);
    }
  }

  private reloadPage = () => {
    window.location.reload();
  };

  private openFreshAtlas = () => {
    const rootUrl = new URL(import.meta.env.BASE_URL || "./", window.location.href);
    rootUrl.search = "";
    rootUrl.hash = "";
    window.history.replaceState(null, "", rootUrl);
    window.location.reload();
  };

  render() {
    const { err, chunkError } = this.state;
    if (!err) return this.props.children;
    if (this.props.silent) return null;

    const { routeLabel, inline, onClose } = this.props;
    const route = routeLabel ?? "this view";
    const offline = chunkError && typeof navigator !== "undefined" && navigator.onLine === false;
    const title = offline ? "You are offline" : chunkError ? `Could not load ${route}` : "Something went wrong";
    const body = offline
      ? `${route.charAt(0).toUpperCase()}${route.slice(1)} is not saved on this device yet. Connect to the internet and open it once; after that it also works offline.`
      : chunkError
        ? "The download failed. The connection may have dropped, or the site was just updated. Try again, or start from a fresh atlas."
        : routeLabel
          ? `${routeLabel.charAt(0).toUpperCase()}${routeLabel.slice(1)} ran into an error. Try the view again, or start again from the atlas home.`
          : "The atlas ran into an error. Try this view again. If a shared link keeps failing, start again from the atlas home.";

    const panel = (
      <div role="alert" className="tc-error-boundary panel p-5">
        <p className="font-atlas text-lg mb-2 text-ice">{title}</p>
        <p className="text-sm text-stone-readable mb-4 max-w-md">{body}</p>
        <div className="tc-error-boundary__actions">
          <button
            type="button"
            className="tc-error-boundary__btn"
            // eslint-disable-next-line jsx-a11y/no-autofocus -- intentional error-recovery affordance
            autoFocus={!inline}
            onClick={this.reloadPage}
          >
            {chunkError ? "Retry download" : "Retry current view"}
          </button>
          {onClose ? (
            <button type="button" className="tc-error-boundary__btn tc-error-boundary__btn--secondary" onClick={() => onClose()}>
              Close
            </button>
          ) : null}
          {offline ? null : (
            <button type="button" className="tc-error-boundary__btn tc-error-boundary__btn--secondary" onClick={this.openFreshAtlas}>
              Open fresh atlas
            </button>
          )}
        </div>
      </div>
    );
    return onClose ? <div className="tc-error-overlay tc-modal-scrim">{panel}</div> : panel;
  }
}
