import type { AvatarState } from './avatar';

export type Mood = 'neutral' | 'happy' | 'concerned';

/** Converte a posição do ponteiro (mão ou mouse) em olhar normalizado -1..1 relativo ao avatar. */
export function lookFromPointer(pointer: { x: number; y: number } | null, center: { x: number; y: number }, reach = 400) {
  if (!pointer) return { x: 0, y: 0 };
  const c = (v: number) => Math.max(-1, Math.min(1, v));
  return { x: c((pointer.x - center.x) / reach), y: c((pointer.y - center.y) / reach) };
}

/** Abertura da boca 0..1: só mexe quando está FALANDO (áudio real); em repouso fica fechada. */
export function mouthOpenness(state: AvatarState, t: number): number {
  if (state !== 'speaking') return 0;
  return 0.25 + 0.35 * Math.abs(Math.sin(t * 11)) * (0.6 + 0.4 * Math.sin(t * 3.1) ** 2);
}

/** Próximo piscar: intervalo aleatório 2–6 s (rand injetável para teste). */
export function nextBlinkAt(now: number, rand: () => number = Math.random) {
  return now + 2 + rand() * 4;
}

/** Piscada: 0 (aberto) .. 1 (fechado) durante ~0,15 s após `blinkStart`. */
export function blinkAmount(t: number, blinkStart: number): number {
  const d = t - blinkStart;
  if (d < 0 || d > 0.15) return 0;
  return Math.sin((d / 0.15) * Math.PI);
}

/** Humor a partir do que o assistente acabou de dizer/ver. */
export function moodFor(overdue: number, state: AvatarState): Mood {
  if (state === 'processing') return 'neutral';
  return overdue > 0 ? 'concerned' : 'happy';
}
