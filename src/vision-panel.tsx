import { useEffect, useRef, useState } from 'react';
import { FilmStripIcon, XIcon } from '@phosphor-icons/react';
import type { BlobBox, Frame, VisionTrace } from './foundry-core';
import { captureScene, VISIBLE_SEEDS } from './vision-scenes';

export type VisionTab = 'raw' | 'processed' | 'overlay';

/** Convert a grayscale Frame into RGBA bytes for ImageData rendering (pure & unit-testable). */
export function frameToRgba(frame: Frame, mode: 'grayscale' | 'edge' = 'grayscale'): Uint8ClampedArray {
  const out = new Uint8ClampedArray(frame.width * frame.height * 4);
  for (let i = 0; i < frame.width * frame.height; i++) {
    const px = Math.max(0, Math.min(255, Math.round(frame.pixels[i] ?? 0)));
    const o = i * 4;
    if (mode === 'edge') {
      // Accent strong edges using the shared Manim palette (anomaly #ff8b94 / parallel #94e8c2).
      if (px >= 140) {
        out[o] = 255; out[o + 1] = 139; out[o + 2] = 148; out[o + 3] = 255;
      } else if (px >= 40) {
        out[o] = 148; out[o + 1] = 232; out[o + 2] = 194; out[o + 3] = 255;
      } else {
        out[o] = 20; out[o + 1] = 21; out[o + 2] = 34; out[o + 3] = 255;
      }
    } else {
      out[o] = px;
      out[o + 1] = px;
      out[o + 2] = px;
      out[o + 3] = 255;
    }
  }
  return out;
}

function FrameCanvas({ frame, mode, boxes }: {
  frame: Frame;
  mode: 'grayscale' | 'edge';
  boxes?: BlobBox[];
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scale = frame.width <= 8 ? 22 : 11;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = frame.width;
    canvas.height = frame.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const bytes = frameToRgba(frame, mode);
    const img = ctx.createImageData(frame.width, frame.height);
    img.data.set(bytes);
    ctx.putImageData(img, 0, 0);
  }, [frame, mode]);

  return (
    <div
      className="vision-canvas-wrap"
      style={{ width: frame.width * scale, height: frame.height * scale }}
    >
      <canvas
        ref={canvasRef}
        className="vision-canvas"
        aria-label={`Vision frame ${frame.width} by ${frame.height}${frame.seed !== undefined ? `, seed ${frame.seed}` : ''}`}
      />
      {boxes && boxes.map((box, i) => (
        <div
          key={`${box.x}-${box.y}-${i}`}
          className={`vision-box${box.label === 'intruder' ? ' is-intruder' : ''}`}
          style={{
            left: box.x * scale,
            top: box.y * scale,
            width: box.w * scale,
            height: box.h * scale,
          }}
          title={`(${box.x}, ${box.y}) ${box.w}×${box.h} area=${box.area}${box.label ? ` · ${box.label}` : ''}`}
        >
          {box.label && <span>{box.label}</span>}
        </div>
      ))}
    </div>
  );
}

const LABELS = ['debris', 'drone', 'intruder'] as const;

export function VisionPanel({ trace, onClose, onWatchLesson, previewAllowed }: {
  trace?: VisionTrace;
  onClose: () => void;
  onWatchLesson?: () => void;
  previewAllowed: boolean;
}) {
  const [tab, setTab] = useState<VisionTab>('raw');
  const [previewSeed, setPreviewSeed] = useState<number>(VISIBLE_SEEDS.optic);

  const fallbackFrame = previewAllowed ? captureScene(previewSeed) : undefined;
  const rawFrame = trace?.rawFrame ?? fallbackFrame;
  const processedFrame = trace?.processedFrame ?? trace?.edgeFrame;
  const displayFrame = tab === 'processed' && processedFrame ? processedFrame : rawFrame;
  const displayMode = tab === 'processed' && trace?.edgeFrame && processedFrame === trace.edgeFrame ? 'edge' : 'grayscale';
  const showOverlay = tab === 'overlay' && trace?.detections && trace.detections.length > 0;
  const maxBin = Math.max(1, ...(trace?.histogram ?? [1]));

  return (
    <aside className="vision-panel" aria-label="Optic Array vision inspector">
      <header className="vision-panel-head">
        <div>
          <span className="vision-kicker">OPTIC ARRAY · INSPECTOR</span>
          <h3>{trace?.missionId ? trace.missionId.replace('vision-', '').toUpperCase() : 'PREVIEW'}</h3>
        </div>
        <div className="vision-head-actions">
          {onWatchLesson && (
            <button type="button" className="vision-lesson-btn" onClick={onWatchLesson}>
              <FilmStripIcon size={14} /> Manim
            </button>
          )}
          <button type="button" className="vision-close-btn" aria-label="Close vision panel" onClick={onClose}>
            <XIcon size={16} />
          </button>
        </div>
      </header>

      <div className="vision-tabs" role="tablist" aria-label="Vision layers">
        {(['raw', 'processed', 'overlay'] as const).map(id => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
          >
            {id === 'raw' ? 'Raw' : id === 'processed' ? 'Processed' : 'Overlay'}
          </button>
        ))}
      </div>

      {!trace && previewAllowed && (
        <div className="vision-seed-picker">
          <label htmlFor="vision-seed-select">Visible seed</label>
          <select
            id="vision-seed-select"
            value={previewSeed}
            onChange={e => setPreviewSeed(Number(e.target.value))}
          >
            <option value={VISIBLE_SEEDS.optic}>101 · Gradient</option>
            <option value={VISIBLE_SEEDS.edges[0]}>103 · Edges</option>
            <option value={VISIBLE_SEEDS.blobs[0]}>105 · Blobs</option>
            <option value={VISIBLE_SEEDS.contacts[0]}>201 · Contact (16×16)</option>
          </select>
        </div>
      )}

      <div className="vision-stage">
        {displayFrame ? (
          <FrameCanvas
            frame={displayFrame}
            mode={displayMode}
            boxes={showOverlay ? trace?.detections : undefined}
          />
        ) : (
          <p className="vision-empty">Run a vision mission (<code>bun run src/optic.ts</code>) to inspect captured telemetry.</p>
        )}
      </div>

      {trace && (
        <dl className="vision-stats">
          <div><dt>Frames</dt><dd>{trace.frames.length} ({trace.frames.filter(f => f.ok).length} ok)</dd></div>
          <div><dt>CPU px cyc</dt><dd>{trace.cpuPixelCycles}</dd></div>
          <div><dt>Stencil w</dt><dd>{trace.gpuStencilWaves}</dd></div>
        </dl>
      )}

      {trace?.histogram && (
        <section className="vision-section" aria-label="Brightness histogram">
          <header><span>Histogram (16 bins)</span><small>thr {trace.threshold ?? 128}</small></header>
          <div className="vision-hist">
            {trace.histogram.map((count, i) => (
              <div
                key={i}
                className={`vision-bar${i >= 8 ? ' is-bright' : ''}`}
                style={{ height: `${Math.max(4, (count / maxBin) * 100)}%` }}
                title={`Bin ${i} (${i * 16}–${i * 16 + 15}): ${count}`}
              />
            ))}
          </div>
        </section>
      )}

      {trace?.queue && (
        <section className="vision-section" aria-label="Stream backpressure metrics">
          <header><span>Stream Queue</span><small>{trace.queue.policy ?? 'fifo'}</small></header>
          <dl className="vision-stats">
            <div><dt>Cap</dt><dd>{trace.queue.capacity}</dd></div>
            <div><dt>Processed</dt><dd>{trace.queue.processed}/{trace.queue.total}</dd></div>
            <div><dt>Dropped</dt><dd>{trace.queue.dropped}</dd></div>
            <div><dt>p95 lat</dt><dd>{trace.queue.p95LatencyMs} ms</dd></div>
          </dl>
        </section>
      )}

      {trace?.confusion && (
        <section className="vision-section" aria-label="Classifier confusion matrix">
          <header>
            <span>Confusion Matrix</span>
            <small>{trace.accuracy !== undefined ? `${(trace.accuracy * 100).toFixed(1)}%` : ''}</small>
          </header>
          <table className="vision-confusion">
            <thead>
              <tr><th />{LABELS.map(l => <th key={l}>{l}</th>)}</tr>
            </thead>
            <tbody>
              {trace.confusion.map((row, r) => (
                <tr key={LABELS[r]}>
                  <th>{LABELS[r]}</th>
                  {row.map((val, c) => (
                    <td key={c} className={r === c ? 'is-diag' : val > 0 ? 'is-miss' : ''}>{val}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </aside>
  );
}
