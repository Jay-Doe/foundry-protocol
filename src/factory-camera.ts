import { OrthographicCamera, Vector3 } from 'three';
import { mapPoint, mapTile, pitch, rise, zone } from './factory-map';

function floorPosition(across: number, height: number, depth: number) {
  return new Vector3(.8 * across + .6 * depth, height, -.6 * across + .8 * depth);
}

export type MapView = { x: number; y: number; width: number; height: number; scale: number };
export const maxZoom = 7;

export function fitScale(width: number, height: number) {
  return Math.min(width / zone.width, height / zone.height);
}

export function startView(width: number, height: number): MapView {
  // Centre the starting die with room to build on every side.
  const scale = Math.max(fitScale(width, height), Math.min(width / 21, height / 13));
  const { x, y } = mapPoint(-.5, -.5);
  return centerView({ x: 0, y: 0, width, height, scale }, x, y);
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

/** Position of a grid point in CSS pixels from the top left of the viewport. */
export function projectTile(view: MapView, column: number, row: number, height = 0) {
  const { x, y } = mapPoint(column, row);
  return {
    x: view.width / 2 + (x - view.x) * view.scale,
    y: view.height / 2 + (y - view.y - height * rise) * view.scale,
  };
}

/** Fractional grid position under a point in the viewport. */
export function pickTile(view: MapView, x: number, y: number) {
  return mapTile(view.x + (x - view.width / 2) / view.scale, view.y + (y - view.height / 2) / view.scale);
}
