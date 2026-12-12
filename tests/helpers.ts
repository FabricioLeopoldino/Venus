import type { Landmark } from '../src/gesture/geometry';

/** 21 landmarks sintéticos: palma de tamanho 0.2 (punho→dedo médio), ponta do indicador em (ix,iy). */
export function hand(ix: number, iy: number, pinchRatio = 1): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
  lm[0] = { x: 0.5, y: 0.8 }; // punho
  lm[9] = { x: 0.5, y: 0.6 }; // base do médio -> palma = 0.2
  lm[8] = { x: ix, y: iy };
  lm[4] = { x: ix + pinchRatio * 0.2, y: iy }; // polegar a pinchRatio*palma do indicador
  return lm;
}
