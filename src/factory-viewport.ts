import { useEffect, useRef, useState, type RefObject } from 'react';
import { OrthographicCamera, WebGLRenderer } from 'three';
import { fitScale, frameFactory, startView, zoomView } from './factory-camera';
import { bindMapNavigation, type Navigate, type PointerTools } from './factory-navigation';
import { createFactoryWorld, type FactoryScene } from './factory-world';

export function useFactoryViewport(shown: FactoryScene, paused: boolean, tools: RefObject<PointerTools>) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { world: state, cursor, selected } = shown;
  const current = useRef({ shown, paused });
  const refresh = useRef<() => void>(null);
  const [unavailable, setUnavailable] = useState(false);
  const navigation = useRef<Navigate | null>(null);
  const [view, setView] = useState(() => startView(800, 400));

  useEffect(() => {
    current.current = { shown: { world: state, cursor, selected }, paused };
    refresh.current?.();
  }, [state, cursor, selected, paused]);

  useEffect(() => {
    const mountedCanvas = canvas.current;
    if (!mountedCanvas) return;
    const element = mountedCanvas;
    const camera = new OrthographicCamera(-1, 1, 1, -1, .1, 120);
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let renderer: WebGLRenderer | undefined;
    try {
      const context = element.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'low-power' });
      if (context) renderer = new WebGLRenderer({ canvas: element, context });
    } catch {
      // Some browsers expose WebGL 2 but cannot initialize it with the current GPU.
    }
    setUnavailable(!renderer);
    const world = renderer ? createFactoryWorld() : undefined;
    let contextLost = false;
    let inView = true;
    let frame = 0;
    let last = 0;
    let time = 0;

    function canDraw() {
      return renderer && world && !contextLost && inView && !document.hidden;
    }

    function canAnimate() {
      return canDraw() && !current.current.paused && !motion.matches;
    }

    function draw() {
      if (!renderer || !world || !canDraw()) return;
      world.animate(time);
      renderer.render(world.scene, camera);
    }

    function advance(now: number) {
      frame = 0;
      if (!canAnimate()) return;
      if (last) time += Math.min((now - last) / 1000, .1);
      last = now;
      draw();
      frame = requestAnimationFrame(advance);
    }

    function sync() {
      world?.update(current.current.shown, time);
      if (canAnimate()) {
        if (!frame) frame = requestAnimationFrame(advance);
      } else {
        cancelAnimationFrame(frame);
        frame = 0;
        last = 0;
        draw();
      }
    }

    let view = startView(element.clientWidth || 800, element.clientHeight || 400);
    let atStart = true;
    const navigate: Navigate = change => {
      view = change(view);
      const start = startView(view.width, view.height);
      atStart = view.x === start.x && view.y === start.y && view.scale === start.scale;
      frameFactory(camera, view);
      setView(view);
      if (!canAnimate()) draw();
    };
    navigation.current = navigate;
    const unbind = bindMapNavigation(element, navigate, tools);

    function resize() {
      const { clientWidth: width, clientHeight: height } = element;
      if (!width || !height) return;
      renderer?.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer?.setSize(width, height, false);
      const zoom = view.scale / fitScale(view.width, view.height);
      navigate(() => atStart ? startView(width, height)
        : zoomView({ ...view, width, height, scale: fitScale(width, height) }, zoom));
    }

    function contextWasLost(event: Event) {
      event.preventDefault();
      contextLost = true;
      setUnavailable(true);
      sync();
    }

    function contextWasRestored() {
      contextLost = false;
      setUnavailable(false);
      resize();
      sync();
    }

    const sizer = new ResizeObserver(resize);
    sizer.observe(element);
    world?.update(current.current.shown, time);
    resize();

    const visibility = new IntersectionObserver(([entry]) => {
      inView = Boolean(entry?.isIntersecting);
      sync();
    });
    visibility.observe(element);
    refresh.current = sync;
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    element.addEventListener('webglcontextlost', contextWasLost);
    element.addEventListener('webglcontextrestored', contextWasRestored);
    sync();
    return () => {
      cancelAnimationFrame(frame);
      refresh.current = null;
      navigation.current = null;
      unbind();
      sizer.disconnect();
      visibility.disconnect();
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      element.removeEventListener('webglcontextlost', contextWasLost);
      element.removeEventListener('webglcontextrestored', contextWasRestored);
      world?.dispose();
      renderer?.dispose();
    };
  }, []);

  const navigate: Navigate = change => navigation.current?.(change);
  return { canvas, view, unavailable, navigate };
}
