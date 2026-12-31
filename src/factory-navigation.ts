import { centerView, startView, zoomView, type MapView } from './factory-camera';

export type Navigate = (change: (view: MapView) => MapView) => void;

/** Pointer actions on the grid. Positions are CSS pixels from the top left of the map. */
export interface PointerTools {
  hover: (x: number, y: number) => void;
  leave: () => void;
  /** A press and release without dragging. `keep` is true while Shift is held. */
  tap: (x: number, y: number, keep: boolean) => void;
  /** When set, dragging draws with the active tool instead of panning. */
  stroke?: (x: number, y: number, start: boolean) => void;
  cancel: () => void;
}

const DRAG_THRESHOLD = 5;

export function bindMapNavigation(element: HTMLCanvasElement, navigate: Navigate, tools?: { readonly current: PointerTools }) {
  const pointers = new Map<number, PointerEvent>();
  let drawing: number | undefined;
  let press: PointerEvent | undefined;

  function local(event: PointerEvent) {
    const bounds = element.getBoundingClientRect();
    return [event.clientX - bounds.left, event.clientY - bounds.top] as const;
  }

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
    if (event.button !== 0 || pointers.size >= 2 || drawing !== undefined) return;
    element.setPointerCapture(event.pointerId);
    if (tools?.current.stroke && !pointers.size) {
      drawing = event.pointerId;
      tools.current.stroke(...local(event), true);
      return;
    }
    press = pointers.size ? undefined : event;
    pointers.set(event.pointerId, event);
  }

  function pointerMove(event: PointerEvent) {
    tools?.current.hover(...local(event));
    if (event.pointerId === drawing) {
      tools?.current.stroke?.(...local(event), false);
      return;
    }
    if (!pointers.has(event.pointerId)) return;
    // Ignore jitter until the press clearly becomes a drag, so clicks still land.
    if (tools && press) {
      if (Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) < DRAG_THRESHOLD) return;
      press = undefined;
    }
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
    if (drawing === event.pointerId) drawing = undefined;
  }

  function pointerUp(event: PointerEvent) {
    const tapped = press?.pointerId === event.pointerId;
    press = undefined;
    release(event);
    if (tapped) tools?.current.tap(...local(event), event.shiftKey);
  }

  function pointerCancel(event: PointerEvent) {
    press = undefined;
    release(event);
  }

  function contextMenu(event: Event) {
    if (!tools) return;
    event.preventDefault();
    tools.current.cancel();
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
  element.addEventListener('lostpointercapture', pointerCancel, { signal });
  element.addEventListener('pointercancel', pointerCancel, { signal });
  element.addEventListener('pointerup', pointerUp, { signal });
  element.addEventListener('pointerleave', () => tools?.current.leave(), { signal });
  element.addEventListener('contextmenu', contextMenu, { signal });
  element.addEventListener('wheel', wheel, { passive: false, signal });
  element.addEventListener('keydown', keydown, { signal });
  return () => controller.abort();
}
