import { useEffect, useRef, useState } from 'react';
import { loadAvatar, type AvatarHandle, type AvatarState } from '../avatar/avatar';

const LABEL: Record<AvatarState, string> = { waiting: 'esperando', listening: 'ouvindo', processing: 'processando', speaking: 'falando' };

/** No MVP a resposta é em texto: "falando" só seria usado com áudio em reprodução. */
export function Avatar({ state, url }: { state: AvatarState; url?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const handle = useRef<AvatarHandle | null>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!canvas.current) return;
    loadAvatar(canvas.current, url).then((h) => {
      if (!alive) return h?.dispose();
      handle.current = h;
      if (!h) setFallback(true);
    });
    return () => { alive = false; handle.current?.dispose(); handle.current = null; };
  }, [url]);

  useEffect(() => { handle.current?.setAvatarState(state); }, [state]);

  return (
    <div className="avatar" role="img" aria-label={`Avatar do assistente, ${LABEL[state]}`}>
      {fallback ? <div className={`avatar-fallback ${state}`} /> : <canvas ref={canvas} />}
      <span className="avatar-state">{LABEL[state]}</span>
    </div>
  );
}
