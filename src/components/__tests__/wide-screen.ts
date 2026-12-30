/** jsdom matches no media query, so a page is the phone's until this is called. Returns the way back. */
export function onWideScreen(): () => void {
  const real = window.matchMedia;
  window.matchMedia = ((query: string) => ({ ...real(query), matches: true, addEventListener() {}, removeEventListener() {} })) as typeof window.matchMedia;
  return () => { window.matchMedia = real; };
}
