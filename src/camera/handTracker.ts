import type { Landmark } from '../gesture/geometry';

export interface HandTracker {
  /** Um quadro → landmarks da mão (ou null). Timestamps sempre crescentes. */
  trackFrame(video: HTMLVideoElement, timestampMs: number): { landmarks: Landmark[]; confidence: number } | null;
  close(): void;
}

/** Carrega o MediaPipe Hand Landmarker em modo VIDEO, uma mão. Rejeita se modelo/WASM faltarem. */
export async function initHandTracker(opts: { wasmPath?: string; modelPath?: string } = {}): Promise<HandTracker> {
  const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
  const fileset = await FilesetResolver.forVisionTasks(opts.wasmPath ?? '/mediapipe/wasm');
  const modelAssetPath = opts.modelPath ?? '/models/hand_landmarker.task';
  const make = (delegate: 'GPU' | 'CPU') =>
    HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath, delegate },
      runningMode: 'VIDEO',
      numHands: 1,
    });
  let landmarker: Awaited<ReturnType<typeof make>>;
  try {
    landmarker = await make('GPU');
  } catch {
    landmarker = await make('CPU');
  }
  let lastTs = -1;
  return {
    trackFrame(video, timestampMs) {
      const ts = timestampMs > lastTs ? timestampMs : lastTs + 1; // estritamente crescente
      lastTs = ts;
      const r = landmarker.detectForVideo(video, ts);
      const lm = r.landmarks?.[0];
      if (!lm) return null;
      return { landmarks: lm, confidence: r.handedness?.[0]?.[0]?.score ?? 1 };
    },
    close() {
      landmarker.close();
    },
  };
}

export interface TrackLoopOptions {
  video: HTMLVideoElement;
  tracker: HandTracker;
  /** inferências por segundo (alvo ajustável) */
  targetFps?: number;
  onFrame(result: { landmarks: Landmark[]; confidence: number } | null, t: number): void;
}

/**
 * Loop síncrono: cada inferência termina antes de agendar a próxima, então nunca
 * acumula quadros atrasados; quadros intermediários são simplesmente descartados.
 * Se travar a UI na máquina do usuário, mover para um Worker (ver README).
 */
export function startTrackLoop(o: TrackLoopOptions): () => void {
  let raf = 0;
  let stopped = false;
  let lastRun = 0;
  let lastVideoTime = -1;
  const interval = 1000 / (o.targetFps ?? 18);
  const tick = () => {
    if (stopped) return;
    const now = performance.now();
    if (now - lastRun >= interval && o.video.readyState >= 2 && o.video.currentTime !== lastVideoTime) {
      lastRun = now;
      lastVideoTime = o.video.currentTime;
      let res = null;
      try { res = o.tracker.trackFrame(o.video, now); } catch { res = null; }
      o.onFrame(res, now);
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => { stopped = true; cancelAnimationFrame(raf); };
}
