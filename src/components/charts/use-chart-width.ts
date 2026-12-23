import { useLayoutEffect, useRef, useState, type RefObject } from "react";

/** The width charts are drawn for; wider boxes scale the drawing up, as before. */
export const CHART_BASE_WIDTH = 560;
const CHART_MIN_WIDTH = 280;

/**
 * Drawing width of a chart, in the pixels it really has. A fixed 560-unit
 * drawing shrinks to fit a phone and its 10 px labels shrink with it, to about
 * 5 px; drawing for the box keeps the labels at their size.
 */
export function useChartWidth(): [RefObject<SVGSVGElement | null>, number] {
  const ref = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(CHART_BASE_WIDTH);
  useLayoutEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    const measure = () => {
      const px = svg.clientWidth || svg.parentElement?.clientWidth || 0;
      if (px > 0) setWidth(Math.round(Math.min(CHART_BASE_WIDTH, Math.max(CHART_MIN_WIDTH, px))));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}
