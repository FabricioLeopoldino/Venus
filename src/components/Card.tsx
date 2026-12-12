import { useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { STATUS_LABEL, type Project } from '../../shared/types';
import { CARD_H, CARD_W } from '../store/layout';
import type { Point } from '../gesture/geometry';

const DRAG_THRESHOLD = 12;

interface Props {
  project: Project;
  pos: Point;
  z: number;
  tilt: number;
  hovered: boolean;
  grabbed: boolean;
  highlighted: boolean;
  selected: boolean;
  onOpen(id: string): void;
  onDragMove(id: string, p: Point): void;
  onDrop(id: string, p: Point): void;
  onDragCancel(): void;
  onNudge(id: string, dx: number, dy: number): void;
  onFocusSibling(id: string, dir: 1 | -1): void;
}

const fmtDate = (s?: string) => (s ? new Date(s + (s.length === 10 ? 'T12:00:00' : '')).toLocaleDateString('pt-BR') : 'Não identificado');

export function Card(p: Props) {
  const { project: pr } = p;
  const drag = useRef<{ sx: number; sy: number; ox: number; oy: number; active: boolean; last: Point } | null>(null);
  const suppressClick = useRef(false);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    drag.current = { sx: e.clientX, sy: e.clientY, ox: e.clientX - p.pos.x, oy: e.clientY - p.pos.y, active: false, last: p.pos };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    if (!d.active && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) <= DRAG_THRESHOLD) return;
    d.active = true;
    d.last = { x: e.clientX - d.ox, y: e.clientY - d.oy };
    p.onDragMove(pr.id, d.last);
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.active) { suppressClick.current = true; p.onDrop(pr.id, d.last); }
  };
  const onPointerCancel = () => {
    if (drag.current?.active) p.onDragCancel();
    drag.current = null;
  };
  const onClick = () => {
    if (suppressClick.current) { suppressClick.current = false; return; }
    p.onOpen(pr.id);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); p.onOpen(pr.id); return; }
    if (e.altKey && e.key.startsWith('Arrow')) {
      e.preventDefault();
      const step = e.shiftKey ? 80 : 20;
      p.onNudge(pr.id, e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0);
      return;
    }
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); p.onFocusSibling(pr.id, 1); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); p.onFocusSibling(pr.id, -1); }
  };

  const style = { width: CARD_W, height: CARD_H, zIndex: p.z, transform: `translate3d(${p.pos.x}px, ${p.pos.y}px, 0)`, '--tilt': `${p.tilt}deg` } as CSSProperties;
  const cls = ['card', `s-${pr.status}`, p.hovered && 'hover', p.grabbed && 'grabbed', p.highlighted && 'highlight', p.selected && 'selected'].filter(Boolean).join(' ');

  return (
    <div
      className={cls} style={style} data-card-id={pr.id} role="button" tabIndex={0}
      aria-label={`${pr.title}. ${STATUS_LABEL[pr.status]}. Enter abre os detalhes; Alt com setas move o cartão.`}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel}
      onClick={onClick} onKeyDown={onKeyDown}
    >
      <div className="card-face">
        <span className="card-status">{STATUS_LABEL[pr.status]}</span>
        <h3>{pr.title}</h3>
        <dl>
          <div><dt>Resp.</dt><dd>{pr.owner ?? 'Não identificado'}</dd></div>
          <div><dt>Prazo</dt><dd>{fmtDate(pr.dueDate)}</dd></div>
        </dl>
        <p className="card-next">{pr.nextStep ?? 'Próximo passo: Não identificado'}</p>
      </div>
    </div>
  );
}
