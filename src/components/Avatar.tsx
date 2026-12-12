import { useEffect, useRef, useState, type RefObject } from 'react';
import { loadAvatar, type AvatarHandle, type AvatarState } from '../avatar/avatar';
import type { Mood } from '../avatar/expression';

const LABEL: Record<AvatarState, string> = { waiting: 'esperando', listening: 'ouvindo', processing: 'processando', speaking: 'falando' };

/** No MVP a resposta é em texto/voz opt-in: "falando" só quando há áudio em reprodução. */
export function Avatar({ state, url, lookRef, mood }: { state: AvatarState; url?: string; lookRef?: RefObject<{ x: number; y: number }>; mood?: Mood }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const handle = useRef<AvatarHandle | null>(null);
  const latest = useRef({ state, mood });
  latest.current = { state, mood };
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    let alive = true;
    let raf = 0;
    if (!canvas.current) return;
    loadAvatar(canvas.current, url).then((h) => {
      if (!alive) return h?.dispose();
      handle.current = h;
      if (!h) return setFallback(true);
      h.setAvatarState(latest.current.state); h.setMood(latest.current.mood ?? 'neutral'); // aplica o que veio antes de carregar
      const poll = () => { const l = lookRef?.current; h.setLook(l?.x ?? 0, l?.y ?? 0); raf = requestAnimationFrame(poll); };
      poll();
    });
    return () => { alive = false; cancelAnimationFrame(raf); handle.current?.dispose(); handle.current = null; };
  }, [url, lookRef]);

  useEffect(() => { handle.current?.setAvatarState(state); }, [state]);
  useEffect(() => { handle.current?.setMood(mood ?? 'neutral'); }, [mood]);

  return (
    <div className="avatar" role="img" aria-label={`Avatar do assistente, ${LABEL[state]}`}>
      {fallback ? <div className={`avatar-fallback ${state}`} /> : <canvas ref={canvas} />}
      <span className="avatar-state">{LABEL[state]}</span>
    </div>
  );
}
