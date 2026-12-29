import { centerView, startView, zoomView, type MapView } from './factory-camera';

export type Navigate = (change: (view: MapView) => MapView) => void;

export function bindMapNavigation(element: HTMLCanvasElement, navigate: Navigate) {
  const pointers = new Map<number, PointerEvent>();

  function gesture() {
    const points = pointers.values();
    const a = points.next().value!;
    const b = points.next().value ?? a;
    return {
      x: (a.clientX + b.clientX) / 2,
      y: (a.clientY + b.clientY) / 2,
      distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
    };
  }

  function pointerDown(event: PointerEvent) {
    if (event.button !== 0 || pointers.size >= 2) return;
    element.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, event);
  }

  function pointerMove(event: PointerEvent) {
    if (!pointers.has(event.pointerId)) return;
    const before = gesture();
    pointers.set(event.pointerId, event);
    const after = gesture();
    const bounds = element.getBoundingClientRect();
    navigate(view => {
      const next = before.distance && after.distance
        ? zoomView(view, after.distance / before.distance,
          before.x - bounds.left - bounds.width / 2, before.y - bounds.top - bounds.height / 2)
        : view;
      return centerView(next, next.x + (before.x - after.x) / next.scale, next.y + (before.y - after.y) / next.scale);
    });
  }

  function release(event: PointerEvent) {
    pointers.delete(event.pointerId);
  }

  function wheel(event: WheelEvent) {
    event.preventDefault();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1);
    const factor = Math.exp(-delta * (event.ctrlKey ? .01 : .002));
    navigate(view => zoomView(view, factor, event.offsetX - view.width / 2, event.offsetY - view.height / 2));
  }

  function keydown(event: KeyboardEvent) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const step = event.shiftKey ? 120 : 48;
    switch (event.key) {
      case 'ArrowLeft': navigate(view => centerView(view, view.x - step / view.scale, view.y)); break;
      case 'ArrowRight': navigate(view => centerView(view, view.x + step / view.scale, view.y)); break;
      case 'ArrowUp': navigate(view => centerView(view, view.x, view.y - step / view.scale)); break;
      case 'ArrowDown': navigate(view => centerView(view, view.x, view.y + step / view.scale)); break;
      case '+': case '=': navigate(view => zoomView(view, 1.3)); break;
      case '-': navigate(view => zoomView(view, 1 / 1.3)); break;
      case 'Home': navigate(view => startView(view.width, view.height)); break;
      default: return;
    }
    event.preventDefault();
  }

  const controller = new AbortController();
  const { signal } = controller;
  element.addEventListener('pointerdown', pointerDown, { signal });
  element.addEventListener('pointermove', pointerMove, { signal });
  element.addEventListener('lostpointercapture', release, { signal });
  element.addEventListener('pointercancel', release, { signal });
  element.addEventListener('pointerup', release, { signal });
  element.addEventListener('wheel', wheel, { passive: false, signal });
  element.addEventListener('keydown', keydown, { signal });
  return () => controller.abort();
}
