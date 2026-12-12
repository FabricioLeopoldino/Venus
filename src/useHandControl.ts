import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { startCamera, stopCamera } from './camera/camera';
import { initHandTracker, startTrackLoop, type HandTracker } from './camera/handTracker';
import { PinchClassifier } from './gesture/classifier';
import { GestureController, type GestureHandlers, type GestureState } from './gesture/controller';
import { PointerSmoother, getPinchRatio, mapPointer } from './gesture/geometry';

export type CameraStatus = 'off' | 'starting' | 'on' | 'error';
const MIN_CONFIDENCE = 0.5;

interface Opts {
  stageRef: RefObject<HTMLElement>;
  videoRef: RefObject<HTMLVideoElement>;
  cursorRef: RefObject<HTMLElement>;
  /** Sempre o handler mais recente (lido via ref a cada quadro). */
  handlers: RefObject<GestureHandlers>;
  /** posição do cursor da mão em coordenadas de tela (client), ou null sem mão */
  onPointer?(clientPoint: { x: number; y: number } | null): void;
}

export function useHandControl({ stageRef, videoRef, cursorRef, handlers, onPointer }: Opts) {
  const [status, setStatus] = useState<CameraStatus>('off');
  const [message, setMessage] = useState<string | null>(null);
  const [gesture, setGesture] = useState<GestureState>('no-hand');

  const stream = useRef<MediaStream | null>(null);
  const tracker = useRef<HandTracker | null>(null);
  const stopLoop = useRef<(() => void) | null>(null);
  const classifier = useRef(new PinchClassifier());
  const smoother = useRef(new PointerSmoother());
  const controller = useRef<GestureController | null>(null);
  if (!controller.current) {
    controller.current = new GestureController({
      hitTest: (p) => handlers.current!.hitTest(p),
      getCardRect: (id) => handlers.current!.getCardRect(id),
      onHover: (id) => handlers.current!.onHover?.(id),
      onGrab: (id) => handlers.current!.onGrab?.(id),
      onDragMove: (id, p) => handlers.current!.onDragMove?.(id, p),
      onDrop: (id, p) => handlers.current!.onDrop?.(id, p),
      onOpen: (id) => handlers.current!.onOpen?.(id),
      onCancel: (id, d, r) => handlers.current!.onCancel?.(id, d, r),
      onState: (s) => setGesture(s),
    });
  }

  const hideCursor = () => { if (cursorRef.current) cursorRef.current.style.display = 'none'; };

  /** stopCamera(): cancela o loop e para todas as tracks. Cancela gesto em curso sem clique. */
  const stop = useCallback(() => {
    controller.current!.cancelGesture('câmera desligada');
    controller.current!.update({ t: performance.now(), pointer: null, pinching: false, reliable: false });
    stopLoop.current?.(); stopLoop.current = null;
    tracker.current?.close(); tracker.current = null;
    stopCamera(stream.current, videoRef.current); stream.current = null;
    classifier.current.reset(); smoother.current.reset();
    hideCursor();
    setStatus('off');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** startCamera(): só a partir do clique em "Ativar câmera". */
  const start = useCallback(async () => {
    if (status === 'starting' || status === 'on') return;
    setStatus('starting'); setMessage(null);
    const cam = await startCamera();
    if (!cam.ok) { setStatus('error'); setMessage(cam.message); return; }
    stream.current = cam.stream;
    const video = videoRef.current!;
    video.srcObject = cam.stream;
    try {
      await video.play();
      tracker.current = await initHandTracker();
    } catch {
      stopCamera(stream.current, video); stream.current = null;
      setStatus('error');
      setMessage('Não consegui carregar o rastreamento de mãos (modelo ausente?). Rode "npm run setup:assets". Mouse e teclado seguem funcionando.');
      return;
    }
    stopLoop.current = startTrackLoop({
      video, tracker: tracker.current, targetFps: 18,
      onFrame: (res, t) => {
        const stage = stageRef.current;
        const c = controller.current!;
        if (!stage || !res || res.confidence < MIN_CONFIDENCE) {
          classifier.current.reset(); smoother.current.reset(); hideCursor(); onPointer?.(null);
          c.update({ t, pointer: null, pinching: false, reliable: false });
          return;
        }
        const rect = stage.getBoundingClientRect();
        const raw = mapPointer(res.landmarks, { width: video.videoWidth, height: video.videoHeight }, { width: rect.width, height: rect.height });
        if (!raw) { c.update({ t, pointer: null, pinching: false, reliable: false }); return; }
        const p = smoother.current.next(raw);
        const pinching = classifier.current.update(getPinchRatio(res.landmarks));
        c.update({ t, pointer: p, pinching, reliable: true });
        onPointer?.({ x: rect.left + p.x, y: rect.top + p.y });
        const el = cursorRef.current;
        if (el) {
          el.style.display = 'block';
          el.style.transform = `translate(${p.x}px, ${p.y}px)`;
          el.classList.toggle('pinching', pinching);
        }
      },
    });
    setStatus('on');
  }, [status]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Mouse/teclado assumem: aborta qualquer gesto sem clique. */
  const cancelGesture = useCallback((reason: string) => controller.current!.cancelGesture(reason), []);

  useEffect(() => {
    const onHide = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', stop);
    return () => { document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', stop); stop(); };
  }, [stop]);

  return { status, message, gesture, start, stop, cancelGesture };
}
