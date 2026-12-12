import { describe, expect, it } from 'vitest';
import { computeInsights } from '../server/insights';
import { FixtureProjectSource } from '../server/fixtureSource';
import { blinkAmount, lookFromPointer, mouthOpenness, moodFor, nextBlinkAt } from '../src/avatar/expression';

describe('insights proativos (só leitura, determinísticos)', () => {
  it('aponta aguardando há ≥3 dias, prazo vencido e sem responsável; ignora concluídos', async () => {
    const fx = new FixtureProjectSource();
    const { projects } = await fx.listProjects();
    const ins = computeInsights(projects, new Date('2026-12-12T12:00:00Z'));
    const ids = ins.map((i) => i.id);
    expect(ids).toContain('stale-waiting:prj-contrato-transportadora'); // 7 dias
    expect(ids).toContain('stale-waiting:prj-orcamento-embalagens'); // 4 dias
    expect(ids.some((x) => x.startsWith('no-owner'))).toBe(false); // todos têm responsável na fixture
    expect(ids.some((x) => x.includes('catalogo'))).toBe(false); // concluído
    expect(ins.every((i) => projects.some((p) => p.id === i.projectId))).toBe(true); // só cartões reais
  });
  it('sem responsável', () => {
    const p = { id: 'b', title: 'B', status: 'pending' as const, evidence: [], updatedAt: '2026-12-11T00:00:00Z' };
    expect(computeInsights([p], new Date('2026-12-12T00:00:00Z')).map((i) => i.kind)).toEqual(['no-owner']);
  });
  it('prazo vencido', () => {
    const p = { id: 'a', title: 'A', status: 'pending' as const, dueDate: '2026-12-01', evidence: [], updatedAt: '2026-12-11T00:00:00Z', owner: 'x' };
    expect(computeInsights([p], new Date('2026-12-12T00:00:00Z')).map((i) => i.kind)).toEqual(['overdue']);
  });
});

describe('expressão do avatar', () => {
  it('olhar: ponteiro à direita do avatar -> x>0, limitado a ±1; sem ponteiro -> centro', () => {
    const c = { x: 100, y: 100 };
    expect(lookFromPointer({ x: 300, y: 100 }, c).x).toBeGreaterThan(0);
    expect(lookFromPointer({ x: 99999, y: -99999 }, c)).toEqual({ x: 1, y: -1 });
    expect(lookFromPointer(null, c)).toEqual({ x: 0, y: 0 });
  });
  it('boca só mexe falando; piscar dura ~0,15s; humor preocupado com pendências atrasadas', () => {
    for (const s of ['waiting', 'listening', 'processing'] as const) expect(mouthOpenness(s, 1.3)).toBe(0);
    expect(mouthOpenness('speaking', 0.2)).toBeGreaterThan(0);
    expect(blinkAmount(10.075, 10)).toBeGreaterThan(0.9);
    expect(blinkAmount(10.5, 10)).toBe(0);
    expect(nextBlinkAt(0, () => 0)).toBe(2);
    expect(moodFor(2, 'waiting')).toBe('concerned');
    expect(moodFor(0, 'waiting')).toBe('happy');
  });
});
