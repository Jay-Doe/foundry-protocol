import type { PointerEvent } from 'react';
import { CornersOutIcon, CrosshairIcon, MinusIcon, PlusIcon } from '@phosphor-icons/react';
import { centerView, fitScale, maxZoom, startView, zoomView, type MapView } from './factory-camera';
import {
  distributedSites,
  factorySites,
  mapPoint,
  peerNodeSites,
  routes,
  tiles,
  zone,
  type FactorySite,
} from './factory-map';
import type { Navigate } from './factory-navigation';

const deck = tiles.filter(tile => tile.kind !== 'ground').map(({ column, row }) => {
  const corners = [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]] as const;
  return 'M' + corners.map(([dx, dy]) => {
    const { x, y } = mapPoint(column + dx, row + dy);
    return `${x.toFixed(3)},${y.toFixed(3)}`;
  }).join(' ') + 'Z';
}).join('');
const tracks = routes.map(route => 'M' + route.map(({ column, row }) => {
  const { x, y } = mapPoint(column, row);
  return `${x},${y}`;
}).join(' ')).join('');

function footprint(view: MapView) {
  const width = view.width / view.scale;
  const height = view.height / view.scale;
  return { x: view.x - width / 2, y: view.y - height / 2, width, height };
}

export function FactoryOverview({ view, navigate, unavailable, devices, focusDevice }: {
  view: MapView;
  navigate: Navigate;
  unavailable: boolean;
  devices: readonly { id: FactorySite; status: string }[];
  focusDevice: FactorySite;
}) {
  const zoom = view.scale / fitScale(view.width, view.height);
  const visible = footprint(view);
  const diagram = <>
    <path d={deck} fill="#393c53" stroke={unavailable ? '#202032' : '#54566e'} strokeWidth=".055" />
    <path d={tracks} fill="none" stroke="#9589ac" strokeWidth=".32" />
    {/* Concentric System Bus + RAM rings around Node 0 on minimap */}
    <circle cx={0} cy={0} r={2.4} fill="none" stroke="#ffb050" strokeOpacity=".45" strokeWidth=".22" />
    <circle cx={0} cy={0} r={4.1} fill="none" stroke="#65efbd" strokeOpacity=".35" strokeWidth=".2" />
    {devices.map(({ id, status }) => {
      const { x, y } = factorySites[id];
      const color = id === focusDevice ? '#efb9ff' : status === 'Online' ? '#85edc4' : '#a9a7bc';
      return <g key={id}>
        <line x2={x} y2={y} stroke={color} strokeOpacity=".5" strokeWidth=".15" />
        <circle cx={x} cy={y} r={id === 'cpu' ? 1.05 : .78} fill={color} stroke="#191725" strokeWidth=".24" />
      </g>;
    })}
    {/* Scattered peer compute nodes (same concentric circle motif!) */}
    {peerNodeSites.map(id => {
      const { x, y } = factorySites[id];
      return <g key={id}>
        <circle cx={x} cy={y} r={1.85} fill="#222536" stroke="#8594c7" strokeWidth=".3" />
        <circle cx={x} cy={y} r={.72} fill="#50587a" stroke="#191725" strokeWidth=".2" />
      </g>;
    })}
    {/* Shared distributed-systems facilities */}
    {distributedSites.map(id => {
      const { x, y } = factorySites[id];
      return <rect key={id} x={x - .95} y={y - .95} width="1.9" height="1.9" transform={`rotate(45 ${x} ${y})`}
        fill="#211e2c" stroke="#d4b8ed" strokeWidth=".35" />;
    })}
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
      viewBox={`${visible.x} ${visible.y} ${visible.width} ${visible.height}`}>{diagram}</svg>}
    <div className="map-tools" role="group" aria-label="Map controls">
      <button title="Zoom out (−)" aria-label="Zoom out" disabled={zoom <= 1}
        onClick={() => navigate(v => zoomView(v, 1 / 1.3))}><MinusIcon /></button>
      <button title="Zoom in (+)" aria-label="Zoom in" disabled={zoom >= maxZoom}
        onClick={() => navigate(v => zoomView(v, 1.3))}><PlusIcon /></button>
      <button title="Show entire network sector" aria-label="Show entire network sector"
        onClick={() => navigate(v => zoomView(v, 0))}><CornersOutIcon /></button>
      <button title="Return to Node 0 (Home)" aria-label="Return to Node 0"
        onClick={() => navigate(v => startView(v.width, v.height))}><CrosshairIcon /></button>
    </div>
    <svg className="factory-minimap" role="img" aria-label="Network sector minimap. Select a location to move the camera."
      viewBox={`${-zone.width / 2} ${-zone.height / 2} ${zone.width} ${zone.height}`}
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        jump(event);
      }}
      onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) jump(event); }}>
      <title>Move camera</title>
      {diagram}
      <rect x={Math.max(-zone.width / 2, visible.x)} y={Math.max(-zone.height / 2, visible.y)}
        width={Math.min(zone.width, visible.width)} height={Math.min(zone.height, visible.height)} stroke="#f1d5ff" fill="#dbb1fc" fillOpacity=".1" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  </>;
}
