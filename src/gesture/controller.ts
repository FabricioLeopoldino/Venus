import type { Point, Rect } from './geometry';
import { dist } from './geometry';

export type GestureState = 'no-hand' | 'pointing' | 'pinch-started' | 'dragging' | 'released' | 'cancelled';

export interface GestureConfig {
  /** deslocamento mínimo (px) para a pinça virar arraste */
  dragThresholdPx: number;
  /** duração máxima (ms) de uma pinça para contar como "toque" que abre o cartão */
  tapMaxMs: number;
}
export const DEFAULT_GESTURE: GestureConfig = { dragThresholdPx: 12, tapMaxMs: 600 };

export interface GestureHandlers {
  hitTest(p: Point): string | null;
  getCardRect(id: string): Rect | null;
  onHover?(id: string | null): void;
  onGrab?(id: string): void;
  /** posição provisória (canto superior esquerdo) durante o arraste; NÃO persiste */
  onDragMove?(id: string, topLeft: Point): void;
  onDrop?(id: string, topLeft: Point): void;
  onOpen?(id: string): void;
  /** gesto abortado; se estava arrastando, descarte a posição provisória */
  onCancel?(id: string | null, wasDragging: boolean, reason: string): void;
  onState?(s: GestureState): void;
}

export interface GestureFrame {
  t: number; // ms
  pointer: Point | null;
  pinching: boolean;
  /** false = mão ausente/pouco confiável */
  reliable: boolean;
}

/**
 * Máquina de estados: sem mão → apontando → pinça iniciada → arrastando → solto/cancelado.
 * Só chama handlers; nunca altera dados de negócio.
 */
export class GestureController {
  state: GestureState = 'no-hand';
  private hover: string | null = null;
  private target: string | null = null;
  private start: Point = { x: 0, y: 0 };
  private startT = 0;
  private offset: Point = { x: 0, y: 0 };
  private lastDrag: Point | null = null;
  /** depois de cancelar, só aceita nova pinça após soltar de verdade */
  private needRelease = false;

  constructor(private h: GestureHandlers, public config: GestureConfig = DEFAULT_GESTURE) {}

  private set(s: GestureState) {
    this.state = s;
    this.h.onState?.(s);
  }

  update(f: GestureFrame) {
    if (!f.pointer || !f.reliable) {
      this.cancelGesture('mão perdida');
      this.setHover(null);
      if (this.state !== 'no-hand') this.set('no-hand');
      return;
    }
    if (this.state === 'no-hand' || this.state === 'released' || this.state === 'cancelled') this.set('pointing');
    if (this.needRelease) {
      if (!f.pinching) this.needRelease = false;
      this.setHover(this.h.hitTest(f.pointer));
      return;
    }

    if (this.state === 'pointing') {
      this.setHover(this.h.hitTest(f.pointer));
      if (f.pinching) this.handlePinchStart(f.pointer, f.t);
    } else if (this.state === 'pinch-started' || this.state === 'dragging') {
      if (f.pinching) this.handlePinchMove(f.pointer);
      else this.handlePinchEnd(f.pointer, f.t);
    }
  }

  handlePinchStart(p: Point, t: number) {
    this.target = this.h.hitTest(p);
    this.start = p;
    this.startT = t;
    this.lastDrag = null;
    const r = this.target ? this.h.getCardRect(this.target) : null;
    this.offset = r ? { x: p.x - r.left, y: p.y - r.top } : { x: 0, y: 0 };
    this.set('pinch-started');
  }

  handlePinchMove(p: Point) {
    if (!this.target) return; // pinça fora de qualquer cartão: não faz nada
    if (this.state === 'pinch-started') {
      if (dist(p, this.start) <= this.config.dragThresholdPx) return;
      this.h.onGrab?.(this.target);
      this.set('dragging');
    }
    this.lastDrag = { x: p.x - this.offset.x, y: p.y - this.offset.y };
    this.h.onDragMove?.(this.target, this.lastDrag);
  }

  handlePinchEnd(p: Point, t: number) {
    const id = this.target;
    if (this.state === 'dragging' && id && this.lastDrag) {
      this.h.onDrop?.(id, this.lastDrag);
    } else if (id && t - this.startT <= this.config.tapMaxMs && this.h.hitTest(p) === id) {
      this.h.onOpen?.(id); // uma única vez, no fim da pinça
    }
    this.target = null;
    this.lastDrag = null;
    this.set('released');
  }

  /** Sem mão confiável, troca para mouse/teclado ou câmera pausada: aborta sem clique. */
  cancelGesture(reason = 'cancelado') {
    if (this.state !== 'pinch-started' && this.state !== 'dragging') return;
    const wasDragging = this.state === 'dragging';
    const id = this.target;
    this.target = null;
    this.lastDrag = null;
    this.needRelease = true;
    this.h.onCancel?.(id, wasDragging, reason);
    this.set('cancelled');
  }

  private setHover(id: string | null) {
    if (id !== this.hover) {
      this.hover = id;
      this.h.onHover?.(id);
    }
  }
}
