import { lazy, type ComponentType, type JSX } from "react";

/** Views whose download failed; each entry asks for that view again. */
const failed = new Set<() => void>();

/**
 * `React.lazy` remembers a failed download until the page is reloaded. This one can start again:
 * the error boundary calls `renewFailedViews` once it has shown the message, so closing it and
 * opening the view again downloads it again.
 */
export function lazyView<P extends object>(load: () => Promise<{ default: ComponentType<P> }>): (props: P) => JSX.Element {
  const start = () => lazy(() => load().catch((error: unknown) => {
    failed.add(renew);
    throw error;
  })) as unknown as ComponentType<P>;
  const current = { View: start() };
  function renew() {
    current.View = start();
  }
  return function LazyView(props: P) {
    return <current.View {...props} />;
  };
}

export function renewFailedViews(): void {
  for (const renew of failed) renew();
  failed.clear();
}
