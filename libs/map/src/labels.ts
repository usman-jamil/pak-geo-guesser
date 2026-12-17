/** A label ready for placement: its box on screen and how much it matters. */
export interface LabelBox {
  id: string;
  /** Lower numbers are placed first and win collisions. */
  priority: number;
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Viewport {
  width: number;
  height: number;
}

const overlaps = (a: LabelBox, b: LabelBox, gap: number) =>
  a.left < b.left + b.width + gap &&
  b.left < a.left + a.width + gap &&
  a.top < b.top + b.height + gap &&
  b.top < a.top + a.height + gap;

/**
 * Chooses which labels to show: most important first, skipping any that would
 * overlap one already placed or that falls outside the viewport. Returns the
 * ids of the labels to show. Pure, so it can be tested without a DOM.
 */
export function placeLabels(boxes: readonly LabelBox[], viewport: Viewport, gap = 2): Set<string> {
  const sorted = [...boxes].sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
  const placed: LabelBox[] = [];
  for (const box of sorted) {
    const offScreen =
      box.left + box.width < 0 || box.top + box.height < 0 || box.left > viewport.width || box.top > viewport.height;
    if (offScreen) continue;
    if (placed.some((other) => overlaps(box, other, gap))) continue;
    placed.push(box);
  }
  return new Set(placed.map((b) => b.id));
}
