import type { PointerEvent } from 'react';
import { CornersOutIcon, CrosshairIcon, MinusIcon, PlusIcon } from '@phosphor-icons/react';
import { centerView, fitScale, maxZoom, startView, zoomView, type MapView } from './factory-camera';
import { mapPoint, zone } from './factory-map';
import type { Navigate } from './factory-navigation';
import type { Cursor } from './factory-world';
import { blueprints, GRID, keepouts, type StructureKind, type World } from './rts-core';

/** Outline of a block of tiles whose top-left tile is (column, row). */
function area(column: number, row: number, width: number, height: number) {
  const left = column - .5;
  const top = row - .5;
  return 'M' + [[left, top], [left + width, top], [left + width, top + height], [left, top + height]].map(([c, r]) => {
    const { x, y } = mapPoint(c!, r!);
    return `${x.toFixed(3)},${y.toFixed(3)}`;
  }).join(' ') + 'Z';
}

const board = area(GRID.minColumn, GRID.minRow, GRID.maxColumn - GRID.minColumn + 1, GRID.maxRow - GRID.minRow + 1);
const blocked = keepouts.map(({ column, row, width, height }) => area(column, row, width, height)).join('');
const colors: Record<StructureKind, string> = {
  cpu: '#ff9d57', bus: '#c98a3f', ram: '#65efbd', storage: '#a59cff', gpu: '#51d5ed', optic: '#9acbff',
};

export function FactoryOverview({ view, navigate, unavailable, world, cursor, selected }: {
  view: MapView;
  navigate: Navigate;
  unavailable: boolean;
  world: World;
  cursor?: Cursor;
  selected?: number;
}) {
  const zoom = view.scale / fitScale(view.width, view.height);
  const width = view.width / view.scale;
  const height = view.height / view.scale;
  const left = view.x - width / 2;
  const top = view.y - height / 2;
  const diagram = <>
    <path d={board} fill="#2c3044" stroke="#626981" strokeWidth=".3" />
    <path d={blocked} fill="#1b1e2c" stroke="#4a5069" strokeWidth=".15" />
    {world.structures.map(({ id, kind, column, row, state }) => (
      <path key={id} d={area(column, row, blueprints[kind].width, blueprints[kind].height)}
        fill={colors[kind]} fillOpacity={state === 'online' ? 1 : .4}
        stroke={id === selected ? '#fff' : '#191725'} strokeWidth={id === selected ? .4 : .12} />
    ))}
    {cursor && <path d={area(cursor.column, cursor.row, blueprints[cursor.kind].width, blueprints[cursor.kind].height)}
      fill={cursor.ok ? '#65efbd' : '#ff6b6b'} fillOpacity=".6" />}
  </>;

  function jump(event: PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width - .5) * zone.width;
    const y = ((event.clientY - rect.top) / rect.height - .5) * zone.height;
    navigate(current => centerView(current.scale <= fitScale(current.width, current.height)
      ? startView(current.width, current.height) : current, x, y));
  }

  return <>
    {unavailable && <svg className="factory-diagram" aria-hidden="true"
      viewBox={`${left} ${top} ${width} ${height}`}>{diagram}</svg>}
    <div className="map-tools" role="group" aria-label="Map controls">
      <button type="button" title="Zoom out (−)" aria-label="Zoom out" disabled={zoom <= 1}
        onClick={() => navigate(v => zoomView(v, 1 / 1.3))}><MinusIcon /></button>
      <button type="button" title="Zoom in (+)" aria-label="Zoom in" disabled={zoom >= maxZoom}
        onClick={() => navigate(v => zoomView(v, 1.3))}><PlusIcon /></button>
      <button type="button" title="Show the whole board" aria-label="Show the whole board"
        onClick={() => navigate(v => zoomView(v, 0))}><CornersOutIcon /></button>
      <button type="button" title="Return to the CPU (Home)" aria-label="Return to the CPU"
        onClick={() => navigate(v => startView(v.width, v.height))}><CrosshairIcon /></button>
    </div>
    <svg className="factory-minimap" role="img" aria-label="Minimap. Select a location to move the camera."
      viewBox={`${-zone.width / 2} ${-zone.height / 2} ${zone.width} ${zone.height}`}
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        jump(event);
      }}
      onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) jump(event); }}>
      <title>Move camera</title>
      {diagram}
      <rect x={Math.max(-zone.width / 2, left)} y={Math.max(-zone.height / 2, top)}
        width={Math.min(zone.width, width)} height={Math.min(zone.height, height)} stroke="#f1d5ff" fill="#dbb1fc" fillOpacity=".1" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  </>;
}
