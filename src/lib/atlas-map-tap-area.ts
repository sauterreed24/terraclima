/** A drawn pin or group, in screen pixels. `want` is the tap radius it gets when nothing is near. */
export interface TapMark {
  id: string;
  x: number;
  y: number;
  /** Radius of what is drawn. */
  r: number;
  want: number;
}

/**
 * How far each mark's invisible tap area may reach. Next to a neighbour it stops halfway across the
 * gap, so a click on something drawn always opens that thing and never the one beside it.
 */
export function tapRadii(marks: readonly TapMark[]): Map<string, number> {
  const radii = new Map<string, number>();
  for (const mark of marks) {
    let reach = mark.want;
    for (const other of marks) {
      if (other === mark) continue;
      const gap = Math.hypot(other.x - mark.x, other.y - mark.y) - mark.r - other.r;
      reach = Math.min(reach, mark.r + gap / 2);
    }
    radii.set(mark.id, Math.max(mark.r, Math.round(reach)));
  }
  return radii;
}
