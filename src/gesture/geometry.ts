export interface Point { x: number; y: number }
export interface Size { width: number; height: number }
export interface Rect { left: number; top: number; width: number; height: number }
/** Landmark normalizado do MediaPipe (0..1 no quadro da câmera, NÃO espelhado). */
export interface Landmark { x: number; y: number; z?: number }

export const LM = { WRIST: 0, THUMB_TIP: 4, INDEX_TIP: 8, MIDDLE_MCP: 9 } as const;

export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Cursor = ponta do indicador.
 *
 * A câmera é exibida como fundo com `object-fit: cover` e espelhada (scaleX(-1)),
 * como um espelho. O quadro bruto NÃO é espelhado, então invertemos X aqui UMA vez
 * (e só aqui) — a mão direita do usuário, que aparece à ESQUERDA do quadro bruto,
 * vai para o lado DIREITO da tela, igual ao que ele vê no vídeo.
 *
 * `video` = tamanho intrínseco do quadro; `viewport` = área onde o vídeo é exibido
 * (cover: escala pelo maior eixo e recorta o excesso, centralizado).
 */
export function mapPointer(
  landmarks: Landmark[],
  video: Size,
  viewport: Size,
  opts: { mirror?: boolean } = {},
): Point | null {
  const tip = landmarks[LM.INDEX_TIP];
  if (!tip || video.width <= 0 || video.height <= 0) return null;
  const mirror = opts.mirror ?? true;
  const nx = mirror ? 1 - tip.x : tip.x;
  const scale = Math.max(viewport.width / video.width, viewport.height / video.height);
  const dispW = video.width * scale;
  const dispH = video.height * scale;
  const offX = (viewport.width - dispW) / 2;
  const offY = (viewport.height - dispH) / 2;
  return {
    x: clamp(nx * dispW + offX, 0, viewport.width),
    y: clamp(tip.y * dispH + offY, 0, viewport.height),
  };
}

/** Distância polegar–indicador ÷ punho→base do dedo médio: pouco sensível à distância da câmera. */
export function getPinchRatio(landmarks: Landmark[]): number | null {
  const t = landmarks[LM.THUMB_TIP];
  const i = landmarks[LM.INDEX_TIP];
  const w = landmarks[LM.WRIST];
  const m = landmarks[LM.MIDDLE_MCP];
  if (!t || !i || !w || !m) return null;
  const palm = dist(w, m);
  if (palm < 1e-6) return null;
  return dist(t, i) / palm;
}

/** Suavização adaptativa: parado = mais suave (sem tremor); rápido = menos atraso. */
export class PointerSmoother {
  private last: Point | null = null;
  constructor(private minAlpha = 0.25, private maxAlpha = 0.85, private speedRefPx = 60) {}
  reset() { this.last = null; }
  next(p: Point): Point {
    if (!this.last) { this.last = p; return p; }
    const speed = dist(p, this.last);
    const alpha = this.minAlpha + (this.maxAlpha - this.minAlpha) * Math.min(1, speed / this.speedRefPx);
    this.last = { x: this.last.x + (p.x - this.last.x) * alpha, y: this.last.y + (p.y - this.last.y) * alpha };
    return this.last;
  }
}

export interface HitCard { id: string; rect: Rect; z: number }

/** Cartão visível por cima dos outros sob o ponteiro (maior z vence). */
export function hitTest(pointer: Point, cards: HitCard[]): string | null {
  let best: HitCard | null = null;
  for (const c of cards) {
    const { left, top, width, height } = c.rect;
    if (pointer.x >= left && pointer.x <= left + width && pointer.y >= top && pointer.y <= top + height) {
      if (!best || c.z > best.z) best = c;
    }
  }
  return best ? best.id : null;
}
