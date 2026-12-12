export interface PinchConfig {
  /** razão abaixo da qual a pinça FECHA */
  closeBelow: number;
  /** razão acima da qual a pinça SOLTA (maior que closeBelow = histerese) */
  releaseAbove: number;
  /** quadros consecutivos exigidos para mudar de estado */
  stableFrames: number;
}

/** Valores iniciais; ajuste com a webcam real (não são constantes universais). */
export const DEFAULT_PINCH: PinchConfig = { closeBelow: 0.28, releaseAbove: 0.45, stableFrames: 2 };

/** classifyGesture: pinça com limiar de fechar ≠ limiar de soltar e janela de estabilidade. */
export class PinchClassifier {
  private pinching = false;
  private streak = 0;
  constructor(public config: PinchConfig = DEFAULT_PINCH) {}

  reset() { this.pinching = false; this.streak = 0; }
  get isPinching() { return this.pinching; }

  update(ratio: number | null): boolean {
    if (ratio === null) { this.reset(); return false; }
    const { closeBelow, releaseAbove, stableFrames } = this.config;
    const wantsToChange = this.pinching ? ratio > releaseAbove : ratio < closeBelow;
    if (wantsToChange) {
      this.streak++;
      if (this.streak >= stableFrames) { this.pinching = !this.pinching; this.streak = 0; }
    } else {
      this.streak = 0; // na zona morta entre os limiares, nada muda
    }
    return this.pinching;
  }
}
