import { describe, expect, it, vi } from 'vitest';
import { PinchClassifier } from '../src/gesture/classifier';
import { GestureController, type GestureHandlers } from '../src/gesture/controller';
import { PointerSmoother, getPinchRatio, hitTest, mapPointer } from '../src/gesture/geometry';
import { hand } from './helpers';

describe('mapPointer: espelhamento e proporção', () => {
  const viewport = { width: 1000, height: 500 };
  it('mão à ESQUERDA do quadro bruto vira cursor à DIREITA da tela (espelho)', () => {
    const left = mapPointer(hand(0.1, 0.5), { width: 1000, height: 500 }, viewport)!;
    const right = mapPointer(hand(0.9, 0.5), { width: 1000, height: 500 }, viewport)!;
    expect(left.x).toBeCloseTo(900);
    expect(right.x).toBeCloseTo(100);
    expect(left.x).toBeGreaterThan(right.x);
  });
  it('sem espelho (mirror:false) mantém o lado', () => {
    expect(mapPointer(hand(0.1, 0.5), { width: 1000, height: 500 }, viewport, { mirror: false })!.x).toBeCloseTo(100);
  });
  it('compensa recorte "cover": vídeo 4:3 numa tela 2:1', () => {
    // vídeo 640x480 em 1000x500: escala 1.5625 -> altura exibida 750, recorta 125px em cima/baixo
    const p = mapPointer(hand(0.5, 0.5), { width: 640, height: 480 }, viewport)!;
    expect(p.x).toBeCloseTo(500);
    expect(p.y).toBeCloseTo(250);
    const top = mapPointer(hand(0.5, 0.0), { width: 640, height: 480 }, viewport)!;
    expect(top.y).toBe(0); // cortado pelo recorte -> preso na borda
    const q = mapPointer(hand(0.5, 0.25), { width: 640, height: 480 }, viewport)!;
    expect(q.y).toBeCloseTo(0.25 * 750 - 125);
  });
});

describe('getPinchRatio / classificador', () => {
  it('não depende da distância à câmera (escala da mão)', () => {
    const near = hand(0.5, 0.3, 0.2);
    const far = near.map((l) => ({ x: 0.5 + (l.x - 0.5) * 0.5, y: 0.5 + (l.y - 0.5) * 0.5 }));
    expect(getPinchRatio(near)).toBeCloseTo(0.2);
    expect(getPinchRatio(far)).toBeCloseTo(0.2);
  });
  it('histerese: fecha <0.28, só solta >0.45, zona morta mantém estado', () => {
    const c = new PinchClassifier({ closeBelow: 0.28, releaseAbove: 0.45, stableFrames: 2 });
    expect(c.update(0.2)).toBe(false); // 1 quadro não basta
    expect(c.update(0.2)).toBe(true);
    expect(c.update(0.35)).toBe(true); // zona morta
    expect(c.update(0.5)).toBe(true);
    expect(c.update(0.5)).toBe(false);
    expect(c.update(0.35)).toBe(false); // zona morta não fecha
  });
  it('um quadro ruidoso não troca o estado', () => {
    const c = new PinchClassifier();
    c.update(0.1); c.update(0.1);
    expect(c.update(0.9)).toBe(true);
    expect(c.update(0.1)).toBe(true);
  });
});

describe('hitTest e suavização', () => {
  it('devolve o cartão de cima', () => {
    const cards = [
      { id: 'a', rect: { left: 0, top: 0, width: 100, height: 100 }, z: 1 },
      { id: 'b', rect: { left: 50, top: 50, width: 100, height: 100 }, z: 2 },
    ];
    expect(hitTest({ x: 60, y: 60 }, cards)).toBe('b');
    expect(hitTest({ x: 10, y: 10 }, cards)).toBe('a');
    expect(hitTest({ x: 400, y: 400 }, cards)).toBeNull();
  });
  it('suaviza tremor sem travar o movimento rápido', () => {
    const s = new PointerSmoother();
    s.next({ x: 100, y: 100 });
    const jitter = s.next({ x: 104, y: 100 });
    expect(jitter.x).toBeGreaterThan(100);
    expect(jitter.x).toBeLessThan(104);
    const fast = s.next({ x: 400, y: 100 });
    expect(fast.x).toBeGreaterThan(300);
  });
});

function setup() {
  const rects: Record<string, { left: number; top: number; width: number; height: number }> = {
    A: { left: 100, top: 100, width: 200, height: 120 },
  };
  const calls = { open: vi.fn(), grab: vi.fn(), move: vi.fn(), drop: vi.fn(), cancel: vi.fn() };
  const h: GestureHandlers = {
    hitTest: (p) => Object.entries(rects).find(([, r]) => p.x >= r.left && p.x <= r.left + r.width && p.y >= r.top && p.y <= r.top + r.height)?.[0] ?? null,
    getCardRect: (id) => rects[id] ?? null,
    onOpen: calls.open, onGrab: calls.grab, onDragMove: calls.move, onDrop: calls.drop, onCancel: calls.cancel,
  };
  const g = new GestureController(h);
  let t = 0;
  const frame = (x: number, y: number, pinching: boolean, reliable = true) => g.update({ t: (t += 50), pointer: { x, y }, pinching, reliable });
  const lost = () => g.update({ t: (t += 50), pointer: null, pinching: false, reliable: false });
  return { g, calls, frame, lost };
}

describe('GestureController', () => {
  it('pinça curta no mesmo alvo abre UMA vez, mesmo segurando vários quadros', () => {
    const { calls, frame } = setup();
    frame(150, 150, false);
    for (let i = 0; i < 6; i++) frame(151, 150, true); // 6 quadros de pinça parada
    expect(calls.open).not.toHaveBeenCalled(); // não abre a cada quadro nem durante a pinça
    frame(151, 150, false);
    expect(calls.open).toHaveBeenCalledTimes(1);
    expect(calls.open).toHaveBeenCalledWith('A');
    frame(151, 150, false); frame(151, 150, false);
    expect(calls.open).toHaveBeenCalledTimes(1);
  });

  it('arraste não dispara clique e mantém o deslocamento do cursor no cartão', () => {
    const { g, calls, frame } = setup();
    frame(150, 150, false);
    frame(150, 150, true); // agarra com offset (50,50)
    frame(155, 150, true); // 5px: abaixo do limiar de 12
    expect(g.state).toBe('pinch-started');
    expect(calls.move).not.toHaveBeenCalled();
    frame(400, 300, true);
    expect(g.state).toBe('dragging');
    expect(calls.grab).toHaveBeenCalledWith('A');
    expect(calls.move).toHaveBeenLastCalledWith('A', { x: 350, y: 250 });
    frame(400, 300, false);
    expect(calls.drop).toHaveBeenCalledWith('A', { x: 350, y: 250 });
    expect(calls.open).not.toHaveBeenCalled();
  });

  it('perder a mão durante o arraste cancela, restaura e não abre', () => {
    const { g, calls, frame, lost } = setup();
    frame(150, 150, false); frame(150, 150, true); frame(400, 300, true);
    lost();
    expect(calls.cancel).toHaveBeenCalledWith('A', true, expect.any(String));
    expect(calls.drop).not.toHaveBeenCalled();
    expect(calls.open).not.toHaveBeenCalled();
    expect(g.state).toBe('no-hand');
  });

  it('mão que volta ainda em pinça não inicia gesto novo até soltar', () => {
    const { calls, frame, lost } = setup();
    frame(150, 150, false); frame(150, 150, true); frame(400, 300, true);
    lost();
    frame(150, 150, true); frame(160, 150, true); frame(150, 150, false);
    expect(calls.open).not.toHaveBeenCalled();
    expect(calls.drop).not.toHaveBeenCalled();
  });

  it('pinça longa sem mover fora de qualquer cartão não faz nada', () => {
    const { calls, frame } = setup();
    frame(700, 600, false);
    for (let i = 0; i < 30; i++) frame(700, 600, true);
    frame(700, 600, false);
    expect(calls.open).not.toHaveBeenCalled();
    expect(calls.grab).not.toHaveBeenCalled();
    expect(calls.drop).not.toHaveBeenCalled();
  });

  it('pinça longa demais sobre o cartão (sem mover) não abre; cancelGesture manual não clica', () => {
    const { calls, frame } = setup();
    frame(150, 150, false);
    for (let i = 0; i < 20; i++) frame(150, 150, true); // 1s > tapMax
    frame(150, 150, false);
    expect(calls.open).not.toHaveBeenCalled();
    const s2 = setup();
    s2.frame(150, 150, false); s2.frame(150, 150, true);
    s2.g.cancelGesture('troca para mouse');
    s2.frame(150, 150, false);
    expect(s2.calls.open).not.toHaveBeenCalled();
  });

  it('pinça que começa no cartão e termina fora dele não abre', () => {
    const { calls, frame } = setup();
    frame(150, 150, false); frame(150, 150, true);
    frame(150, 150, false); // solta no mesmo lugar abre; aqui testamos o contrário:
    expect(calls.open).toHaveBeenCalledTimes(1);
    const s = setup();
    s.frame(150, 150, false); s.frame(150, 150, true);
    s.frame(155, 150, true);
    s.frame(158, 230, false); // 80px abaixo, fora do cartão
    expect(s.calls.open).not.toHaveBeenCalled();
  });
});
