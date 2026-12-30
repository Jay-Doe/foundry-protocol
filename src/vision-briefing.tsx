import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowRightIcon, XIcon } from '@phosphor-icons/react';
import visionIntroClip from './media/vision-intro.mp4' with { type: 'file' };
import visionIntroPoster from './media/vision-intro.png' with { type: 'file' };

const transcript = [
  'To a computer, an image is never a shape—it is a flat array of brightness numbers between zero and two hundred fifty-five, paired with width and height.',
  'Scanning every pixel sequentially on Node Zero’s CPU costs one cycle per eight pixels, so even two passes overflow your twelve-cycle budget. Independent point operations belong across the GPU’s four SIMD lanes.',
  'Finding edges requires a three-by-three neighborhood stencil with an edge-replicated halo border. Sobel weights turn sharp brightness transitions into crisp edge signals.',
  'From there, sequential flood-fill extracts bounding boxes on the CPU, bounded FIFO queues tame bursty ten-frame-per-second streams, and a deterministic centroid classifier labels every contact on the sector map.',
] as const;

export function VisionBriefing({ onClose, onStartVision }: {
  onClose: () => void;
  onStartVision: () => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [failed, setFailed] = useState(false);

  useLayoutEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);

  return (
    <dialog
      className="lesson-deck vision-briefing"
      ref={modal}
      aria-labelledby="vision-briefing-title"
      onCancel={e => { e.preventDefault(); onClose(); }}
    >
      <header className="lesson-header">
        <span id="vision-briefing-title">Optic Array · Computer Vision Briefing</span>
        <button type="button" className="lesson-close" aria-label="Close briefing" onClick={onClose}>
          <XIcon size={20} />
        </button>
      </header>
      <div className="vision-briefing-body">
        <div className="briefing-player-shell">
          {failed ? (
            <img
              src={visionIntroPoster}
              alt="Manim overview of the Optic Array computer vision pipeline from raw pixel arrays to GPU stencils, blobs, streams, and classification."
              width={1280}
              height={720}
            />
          ) : (
            <video
              src={visionIntroClip}
              poster={visionIntroPoster}
              width={1280}
              height={720}
              controls
              playsInline
              preload="metadata"
              aria-label="Manim introduction video for the Computer Vision Optic Array module"
              onError={() => setFailed(true)}
            />
          )}
        </div>
        <details className="briefing-transcript">
          <summary>Show narration script</summary>
          {transcript.map(line => <p key={line}>{line}</p>)}
        </details>
      </div>
      <footer className="lesson-nav">
        <button type="button" onClick={onClose}>Close</button>
        <span>7 missions · Vision I–III</span>
        <button type="button" className="lesson-next" onClick={onStartVision}>
          Start Vision I <ArrowRightIcon size={16} />
        </button>
      </footer>
    </dialog>
  );
}
