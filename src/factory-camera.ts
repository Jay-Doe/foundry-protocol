import { OrthographicCamera, Vector3 } from 'three';
import { factorySites, pitch, zone, type FactorySite } from './factory-map';

function floorPosition(across: number, height: number, depth: number) {
  return new Vector3(.8 * across + .6 * depth, height, -.6 * across + .8 * depth);
}

export type MapView = { x: number; y: number; width: number; height: number; scale: number };
export const maxZoom = 7;

export function fitScale(width: number, height: number) {
  return Math.min(width / zone.width, height / zone.height);
}

export function startView(width: number, height: number): MapView {
  // Frame Node 0's concentric rings + Database + GPU Bus + GPU cleanly while keeping scattered peer nodes outside.
  const clearance = Math.max(0, Math.min(1, (Math.max(2.15 * height, 695) - width) / 150));
  const inset = Math.min(68, height * .22) * clearance;
  const scale = Math.min(width / 17.2, (height - inset) / 10.6);
  return centerView({ x: 0, y: 0, width, height, scale }, 0, .05 + inset * .35 / scale);
}

export function centerView(view: MapView, x: number, y: number): MapView {
  const limitX = Math.max(0, (zone.width - view.width / view.scale) / 2);
  const limitY = Math.max(0, (zone.height - view.height / view.scale) / 2);
  return {
    ...view,
    x: limitX ? Math.max(-limitX, Math.min(limitX, x)) : 0,
    y: limitY ? Math.max(-limitY, Math.min(limitY, y)) : 0,
  };
}

// Anchor offsets are in CSS pixels from the middle of the viewport.
export function zoomView(view: MapView, factor: number, dx = 0, dy = 0) {
  const min = fitScale(view.width, view.height);
  const scale = Math.max(min, Math.min(min * maxZoom, view.scale * factor));
  const shift = 1 / view.scale - 1 / scale;
  return centerView({ ...view, scale }, view.x + dx * shift, view.y + dy * shift);
}

export function frameFactory(camera: OrthographicCamera, view: MapView) {
  camera.right = view.width / (2 * view.scale);
  camera.left = -camera.right;
  camera.top = view.height / (2 * view.scale);
  camera.bottom = -camera.top;
  const target = floorPosition(view.x, 0, view.y / pitch);
  camera.position.set(18, 25, 24).add(target);
  camera.lookAt(target);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

export function projectFactorySite(camera: OrthographicCamera, site: FactorySite) {
  const { x, y, markerDepth } = factorySites[site];
  const projected = floorPosition(x, .15, y / pitch + markerDepth).project(camera);
  return { x: 50 + projected.x * 50, y: 50 - projected.y * 50 };
}
