// Isometric projection of the build grid, shared by the 3D scene, the minimap and pointer picking.
import { isKeepout, onBoard } from './rts-core';

export const tileSize = 1.5;
export const pitch = 25 / Math.hypot(25, 30);
/** Screen height of one unit of altitude. */
export const rise = 30 / Math.hypot(25, 30);
export const zone = { width: 52, height: 31 };

export function mapPoint(column: number, row: number) {
  return {
    x: (.8 * column - .6 * row) * tileSize,
    y: (.6 * column + .8 * row) * tileSize * pitch,
  };
}

/** Inverse of mapPoint. Whole numbers are tile centres. */
export function mapTile(x: number, y: number) {
  const across = x / tileSize;
  const depth = y / (tileSize * pitch);
  return { column: .8 * across + .6 * depth, row: -.6 * across + .8 * depth };
}

export const tiles: { column: number; row: number; kind: 'board' | 'keepout' | 'ground' }[] = [];
for (let column = -24; column <= 24; column++) {
  for (let row = -24; row <= 24; row++) {
    tiles.push({ column, row, kind: !onBoard(column, row) ? 'ground' : isKeepout(column, row) ? 'keepout' : 'board' });
  }
}
