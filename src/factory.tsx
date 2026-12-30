import type { CSSProperties } from 'react';
import {
  BroadcastIcon,
  CpuIcon,
  DatabaseIcon,
  EyeIcon,
  FastForwardIcon,
  GitBranchIcon,
  GraphicsCardIcon,
  HardDrivesIcon,
  PauseIcon,
  PlayIcon,
  PlugsConnectedIcon,
  SkipForwardIcon,
} from '@phosphor-icons/react';
import {
  activeCycleBudget,
  GPU_LANES,
  MAX_CPU_CORES,
  type FoundryState,
  type RunTelemetry,
} from './foundry-core';
import { FactoryOverview } from './factory-overview';
import { useFactoryViewport } from './factory-viewport';
import type { Mission } from './missions';

export interface RtsControls {
  paused: boolean;
  speed: 1 | 2;
  waveNumber: number;
  lastOk: boolean;
  onTogglePause: () => void;
  onStep: () => void;
  onToggleSpeed: () => void;
}

export function Factory({ foundry, focusDevice, paused, telemetry, rts, onOpenVisionPanel, visionActive }: {
  foundry: FoundryState;
  focusDevice: Mission['device'];
  paused: boolean;
  telemetry?: RunTelemetry;
  rts?: RtsControls;
  onOpenVisionPanel?: () => void;
  visionActive?: boolean;
}) {
  const { canvas, positions, unavailable, view, navigate } = useFactoryViewport(foundry, paused);
  const devices = [
    { id: 'cpu', label: `CPU (${foundry.cpuCores}/${MAX_CPU_CORES} cores)`, icon: CpuIcon, status: 'Online' },
    { id: 'bus', label: 'System Bus', icon: GitBranchIcon, status: foundry.bus ? 'Online' : 'Offline' },
    { id: 'ram', label: 'RAM Ring', icon: HardDrivesIcon, status: foundry.ram ? 'Online' : 'Offline' },
    { id: 'database', label: 'Database', icon: DatabaseIcon, status: foundry.database ? 'Online' : foundry.dbBus ? 'Bus open' : 'Offline' },
    { id: 'gpuBus', label: 'GPU Bus (PCIe)', icon: PlugsConnectedIcon, status: foundry.gpuBus ? 'Online' : 'Offline' },
    { id: 'gpu', label: `GPU (${GPU_LANES} lanes)`, icon: GraphicsCardIcon, status: foundry.gpu ? 'Online' : 'Offline' },
    { id: 'camera', label: 'Optic Array', icon: EyeIcon, status: foundry.vision ? 'Online' : foundry.visionBus ? 'Bus open' : 'Offline' },
  ] as const;

  const remoteMarkers = [
    { id: 'node1', name: 'Node 1', hint: foundry.realtime ? 'Peer node · Stage 3' : 'Identical node · offline' },
    { id: 'node2', name: 'Node 2', hint: foundry.realtime ? 'Peer node · Stage 3' : 'Identical node · offline' },
    { id: 'node3', name: 'Node 3', hint: foundry.realtime ? 'Peer node · Stage 4' : 'Identical node · offline' },
    { id: 'gateway', name: 'API Gateway', hint: foundry.realtime ? 'Load balancer · Stage 3' : 'Distributed · offline' },
    { id: 'queue', name: 'Message Queue', hint: foundry.realtime ? 'Event broker · Stage 4' : 'Distributed · offline' },
    { id: 'dbCluster', name: 'DB Cluster', hint: foundry.realtime ? 'Replicated DB · Stage 5' : 'Distributed · offline' },
  ] as const;

  const budget = activeCycleBudget(foundry);
  const records = Object.keys(foundry.records).length;
  const busRamMetric = !foundry.bus
    ? 'Bus offline'
    : !foundry.ram
      ? 'Bus live · RAM off'
      : telemetry?.ramSlots.length
        ? `RAM ${telemetry.ramSlots.length} flushed`
        : 'Bus + RAM online';
  const gpuMetric = !foundry.gpuBus
    ? 'PCIe Bus off'
    : !foundry.gpu
      ? 'Bus open · GPU off'
      : foundry.realtime
        ? `${foundry.wavesSettled} waves · ${foundry.gpuWavesTotal}w`
        : `${GPU_LANES} lanes · ${foundry.gpuWavesTotal}w`;

  return (
    <section className="factory-panel" aria-labelledby="factory-heading" data-tour="factory">
      <div className={`factory-scene${unavailable ? ' map-only' : ''}`}
        data-detail={view.scale < 15 ? 'overview' : view.scale < 26 ? 'compact' : 'full'}>
        <canvas className="factory-canvas" ref={canvas} tabIndex={0}
          aria-label="Node 0 and network sector map. Drag or use arrow keys to pan, plus and minus to zoom, Home to return to Node 0." />
        <FactoryOverview view={view} navigate={navigate} unavailable={unavailable} devices={devices} focusDevice={focusDevice} />
        <header className="factory-hud">
          <div className="view-label">
            <span>{foundry.realtime ? 'SECTOR 01 · NETWORK RTS LIVE' : 'SECTOR 01 · CONCENTRIC NODE BOOT'}</span>
            <h1 id="factory-heading">NODE 0 · {foundry.cpuCores}/{MAX_CPU_CORES} CORES</h1>
          </div>
          <div className="hud-status-stack">
            <span className={`feed-state ${paused || unavailable ? 'is-paused' : ''}`}>
              <i />{unavailable ? 'Map view' : paused ? 'Paused' : foundry.realtime ? 'RTS Live' : 'Step mode'}
            </span>
            {onOpenVisionPanel && (
              <button
                type="button"
                className={`vision-hud-btn${visionActive ? ' is-open' : ''}`}
                title="Open Optic Array Vision inspector"
                onClick={onOpenVisionPanel}
              >
                <EyeIcon size={13} weight={foundry.vision ? 'fill' : 'regular'} />
                <span>Vision{foundry.framesProcessed > 0 ? ` · ${foundry.framesProcessed}` : ''}</span>
              </button>
            )}
            {foundry.realtime && rts && (
              <div className={`rts-bar${rts.lastOk ? '' : ' is-degraded'}`} role="region" aria-label="Real-time RTS controls">
                <span className="rts-wave">WAVE #{rts.waveNumber}{rts.lastOk ? '' : ' · DEGRADED'}</span>
                <button type="button" title={rts.paused ? 'Resume live waves' : 'Pause live waves'}
                  onClick={rts.onTogglePause}>
                  {rts.paused ? <PlayIcon size={13} weight="fill" /> : <PauseIcon size={13} weight="fill" />}
                </button>
                <button type="button" title="Step one live wave" onClick={rts.onStep}>
                  <SkipForwardIcon size={13} weight="fill" />
                </button>
                <button type="button" title="Toggle tick speed" onClick={rts.onToggleSpeed}>
                  <FastForwardIcon size={13} /> {rts.speed}x
                </button>
              </div>
            )}
          </div>
        </header>
        {devices.map(({ id, label, icon: Icon, status }) => {
          const { x, y } = positions[id];
          if (x < 0 || x > 100 || y < 0 || y > 100) return null;
          const selected = id === focusDevice;
          const online = status === 'Online';
          return (
            <div key={id} className={`device${selected ? ' selected' : ''}${online ? ' online' : ''}${x > 55 ? ' label-left' : ''}`}
              style={{ '--marker-x': `${x}%`, '--marker-y': `${y}%` } as CSSProperties}>
              <span className="device-icon" title={`${label}: ${status}`} role="img" aria-label={`${label}: ${status}`}>
                <Icon size={16} weight={selected ? 'fill' : 'regular'} />
              </span>
              <span className="device-label" aria-hidden="true">{label}</span>
            </div>
          );
        })}
        {remoteMarkers.map(({ id, name, hint }) => {
          const { x, y } = positions[id];
          if (x < 0 || x > 100 || y < 0 || y > 100) return null;
          return (
            <div className={`hub-marker${x > 55 ? ' hub-right' : ''}${foundry.realtime ? ' hub-ready' : ''}`} key={id}
              style={{ '--marker-x': `${x}%`, '--marker-y': `${y}%` } as CSSProperties}>
              <BroadcastIcon size={14} aria-hidden="true" />
              <span>{name}<small>{hint}</small></span>
            </div>
          );
        })}
        <span className="scene-corner top-left" aria-hidden="true" /><span className="scene-corner top-right" aria-hidden="true" />
        <span className="scene-corner bottom-left" aria-hidden="true" /><span className="scene-corner bottom-right" aria-hidden="true" />
      </div>
      <dl className="factory-metrics">
        <div>
          <CpuIcon size={17} />
          <dt>CPU ({foundry.cpuCores}/{MAX_CPU_CORES})</dt>
          <dd className={telemetry?.overload ? 'offline' : 'online'}>{foundry.cyclesLeft}/{budget} <small>cyc</small></dd>
        </div>
        <div>
          <HardDrivesIcon size={17} />
          <dt>Bus / RAM</dt>
          <dd className={foundry.ram ? 'online' : foundry.bus ? 'online' : 'offline'}>{busRamMetric}</dd>
        </div>
        <div>
          <DatabaseIcon size={17} />
          <dt>Database</dt>
          <dd className={foundry.database ? 'online' : 'offline'}>{foundry.database ? `${records} ${records === 1 ? 'record' : 'records'}` : foundry.dbBus ? 'Bus open' : 'Offline'}</dd>
        </div>
        <div>
          <GraphicsCardIcon size={17} />
          <dt>{foundry.realtime ? 'RTS / GPU' : 'GPU Bus'}</dt>
          <dd className={foundry.gpu ? 'online' : 'offline'}>{gpuMetric}</dd>
        </div>
      </dl>
    </section>
  );
}
