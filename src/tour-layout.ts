type Size = { width: number; height: number };
type Bounds = { top: number; right: number; bottom: number; left: number };

const margin = 16;
const gap = 16;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

export function placeTour(viewport: Size, card: Size, target: Bounds | undefined, scrollTop: number, maxScroll: number) {
  const maxLeft = viewport.width - card.width - margin;
  const maxTop = viewport.height - card.height - margin;
  if (!target) {
    return { left: (viewport.width - card.width) / 2, top: (viewport.height - card.height) / 2, scrollBy: 0 };
  }

  function reveal(bounds: Bounds, start: number, end: number) {
    const revealBy = Math.min(Math.max(0, bounds.bottom - end), bounds.top - start);
    const scrollBy = clamp(revealBy, -scrollTop, maxScroll - scrollTop);
    const top = bounds.top - scrollBy;
    const bottom = bounds.bottom - scrollBy;
    const visible = Math.max(0, Math.min(bottom, end) - Math.max(top, start));
    return { top, bottom, scrollBy, visible, headerVisible: top >= start && top < end };
  }

  const right = target.right + gap;
  const left = target.left - gap - card.width;
  if (right <= maxLeft || left >= margin) {
    const section = reveal(target, margin, viewport.height - margin);
    return {
      left: right <= maxLeft ? right : left,
      top: clamp((section.top + section.bottom - card.height) / 2, margin, maxTop),
      scrollBy: section.scrollBy,
    };
  }

  // Reserve room for the card on each side and choose the view that exposes more of the section.
  const below = reveal(target, margin, maxTop - gap);
  const above = reveal(target, margin + card.height + gap, viewport.height - margin);
  const placeBelow = below.visible > above.visible || (below.visible === above.visible && (
    below.headerVisible !== above.headerVisible ? below.headerVisible : Math.abs(below.scrollBy) <= Math.abs(above.scrollBy)
  ));
  const section = placeBelow ? below : above;
  return {
    left: clamp((target.left + target.right - card.width) / 2, margin, maxLeft),
    top: clamp(placeBelow ? section.bottom + gap : section.top - gap - card.height, margin, maxTop),
    scrollBy: section.scrollBy,
  };
}
