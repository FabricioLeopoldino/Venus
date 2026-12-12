import type { AddressInfo } from 'node:net';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../server/app';
import { __resetRateLimitForTests, handleChat } from '../server/chat';
import { CANDLE_BARCODE_ID, FixtureProjectSource } from '../server/fixtureSource';
import { ALLOWED_TOOLS, TOOL_DEFINITIONS, executeTool } from '../server/tools';

let fx: FixtureProjectSource;
beforeEach(() => { fx = new FixtureProjectSource({ now: () => new Date('2026-12-12T10:00:00Z') }); __resetRateLimitForTests(); });

describe('ferramentas: só duas, validadas', () => {
  it('expõe exatamente list_projects e get_project', () => {
    expect([...ALLOWED_TOOLS]).toEqual(['list_projects', 'get_project']);
    expect(TOOL_DEFINITIONS.map((t) => t.name)).toEqual(['list_projects', 'get_project']);
  });
  it('recusa ferramenta fora da lista (e-mail, shell, sql)', async () => {
    for (const name of ['send_email', 'run_shell', 'query_db', '__proto__', 42]) {
      const r = await executeTool(fx, name, {});
      expect(r.ok).toBe(false);
    }
  });
  it('recusa projeto não autorizado, inexistente e ID malformado', async () => {
    for (const id of ['prj-restrito-financeiro', 'prj-nao-existe', '../etc/passwd', '', 123]) {
      const r = await executeTool(fx, 'get_project', { projectId: id });
      expect(r.ok).toBe(false);
    }
  });
  it('recusa argumentos extras e status inválido', async () => {
    expect((await executeTool(fx, 'list_projects', { status: 'hacked' })).ok).toBe(false);
    expect((await executeTool(fx, 'list_projects', { limit: 1000 })).ok).toBe(false);
    expect((await executeTool(fx, 'get_project', { projectId: 'prj-site-loja', raw: true })).ok).toBe(false);
  });
  it('lista nunca inclui projeto restrito', async () => {
    const r = await executeTool(fx, 'list_projects', {});
    expect(r.ok && r.projects.some((p) => p.id.includes('restrito'))).toBe(false);
  });
});

describe('chat: validação e modo DEMO', () => {
  const deps = () => ({ source: fx, mode: 'DEMO' as const });
  it('valida sessão e mensagem', async () => {
    await expect(handleChat({ sessionId: 'x', message: 'oi' }, deps())).rejects.toThrow(/Sessão/);
    await expect(handleChat({ sessionId: 'sessao-valida-1', message: '   ' }, deps())).rejects.toThrow(/vazia/);
    await expect(handleChat({ sessionId: 'sessao-valida-1', message: 'a'.repeat(1001) }, deps())).rejects.toThrow(/longa/);
    await expect(handleChat(null, deps())).rejects.toThrow();
  });
  it('"O que tá esperando resposta?" aponta cartões e evidências reais', async () => {
    const r = await handleChat({ sessionId: 'sessao-valida-1', message: 'O que tá esperando resposta?' }, deps());
    expect(r.mode).toBe('DEMO');
    expect(r.cardIds).toEqual(['prj-orcamento-embalagens', 'prj-contrato-transportadora']);
    expect(r.consulted[0]).toBe('list_projects(waiting)');
    expect(r.evidence.every((e) => r.cardIds.includes(e.projectId))).toBe(true);
    expect(r.text).toMatch(/Não identificado/); // campo ausente não é inventado
  });
  it('"Qual o próximo passo do Candle?" cita o cartão e a fonte', async () => {
    const r = await handleChat({ sessionId: 'sessao-valida-1', message: 'Qual o próximo passo do Candle?' }, deps());
    expect(r.cardIds).toContain('prj-candle-lancamento');
    expect(r.evidence.length).toBeGreaterThan(0);
  });
  it('sem evidência, diz que não há', async () => {
    const r = await handleChat({ sessionId: 'sessao-valida-1', message: 'Qual o próximo passo do Zeppelin?' }, deps());
    expect(r.cardIds).toEqual([]);
    expect(r.text).toMatch(/Não encontrei/);
  });
});

describe('chat LIVE com Claude falso: backend recusa o que o modelo pedir fora do contrato', () => {
  it('ferramenta proibida e projeto restrito voltam como erro; só cartões consultados são destacados', async () => {
    const create = vi
      .fn()
      .mockResolvedValueOnce({
        stop_reason: 'tool_use',
        content: [
          { type: 'tool_use', id: 't1', name: 'send_email', input: { to: 'x@y.z' } },
          { type: 'tool_use', id: 't2', name: 'get_project', input: { projectId: 'prj-restrito-financeiro' } },
          { type: 'tool_use', id: 't3', name: 'get_project', input: { projectId: 'prj-site-loja' } },
        ],
      })
      .mockResolvedValueOnce({
        stop_reason: 'end_turn',
        content: [{ type: 'text', text: 'Veja [[prj-site-loja]] e [[prj-restrito-financeiro]].' }],
      });
    const r = await handleChat({ sessionId: 'sessao-live-01', message: 'oi' }, { source: fx, mode: 'LIVE', anthropic: { messages: { create } } });
    const toolResults = create.mock.calls[1][0].messages.at(-1).content;
    expect(toolResults[0]).toMatchObject({ tool_use_id: 't1', is_error: true });
    expect(toolResults[1]).toMatchObject({ tool_use_id: 't2', is_error: true });
    expect(toolResults[2].is_error).toBeUndefined();
    expect(r.cardIds).toEqual(['prj-site-loja']);
    expect(r.text).not.toContain('prj-restrito');
    expect(create.mock.calls[0][0].tools.map((t: { name: string }) => t.name)).toEqual(['list_projects', 'get_project']);
  });
  it('falha da API vira erro tratável, sem vazar detalhes', async () => {
    const create = vi.fn().mockRejectedValue(new Error('401 sk-ant-segredo'));
    await expect(
      handleChat({ sessionId: 'sessao-live-02', message: 'oi' }, { source: fx, mode: 'LIVE', anthropic: { messages: { create } } }),
    ).rejects.toThrow('Falha ao consultar o Claude.');
  });
});

describe('HTTP', () => {
  async function withServer<T>(fn: (base: string) => Promise<T>) {
    const server = createApp({ source: fx, fixture: fx, mode: 'DEMO' }).listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    try { return await fn(`http://127.0.0.1:${(server.address() as AddressInfo).port}`); } finally { server.close(); }
  }
  it('404 para projeto restrito; 400 para chat inválido; /api/projects rotula DEMO', async () => {
    await withServer(async (base) => {
      expect((await fetch(`${base}/api/projects/prj-restrito-financeiro`)).status).toBe(404);
      expect((await fetch(`${base}/api/projects/prj-site-loja`)).status).toBe(200);
      const bad = await fetch(`${base}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: 'x', message: 'oi' }) });
      expect(bad.status).toBe(400);
      const list = await (await fetch(`${base}/api/projects`)).json();
      expect(list.meta.origin).toBe('DEMO');
    });
  });
});

describe('Cenário Candle (SIMULADO): pendência com fonte -> mesma tarefa fecha, sem duplicar, sem e-mail', () => {
  it('fluxo completo', async () => {
    const count = async () => (await fx.listProjects()).projects.filter((p) => p.id === CANDLE_BARCODE_ID);
    expect(await count()).toHaveLength(0);

    fx.advanceCandle(); // mensagem pede barcode
    let [t] = await count();
    expect(t.status).toBe('pending');
    expect(t.evidence).toHaveLength(1);
    expect(t.evidence[0].label).toMatch(/simulada/i);

    fx.advanceCandle(); // atualização: enviado
    const after = await count();
    expect(after).toHaveLength(1); // não duplicou
    [t] = after;
    expect(t.status).toBe('done'); // a MESMA tarefa fechou
    expect(t.evidence).toHaveLength(2); // ganhou a 2ª fonte

    fx.advanceCandle(); // chamar de novo não muda nada
    expect(await count()).toHaveLength(1);

    // dedupe: reenviar o mesmo evento não duplica nem repete evidência
    fx.ingest({ dedupeKey: 'candle-barcode', kind: 'sent', at: '2026-12-12T11:00:00Z', evidence: t.evidence[1] });
    const [again] = await count();
    expect(again.evidence).toHaveLength(2);

    expect(fx.sideEffects).toEqual([]); // nenhum e-mail/efeito externo
    expect(TOOL_DEFINITIONS.some((d) => /mail|send/i.test(d.name))).toBe(false);
  });
});
