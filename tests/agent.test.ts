import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAgentApp } from '../agent/app';
import { slugify, validateAction } from '../agent/actions';

let tmp: string, root: string, notes: string, outside: string;
const runner = vi.fn(async () => {});
const TOKEN = 't0ken-de-teste';
let clock = new Date('2026-12-12T10:00:00Z');

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-'));
  root = path.join(tmp, 'HoloDesk'); notes = path.join(root, 'Notas'); outside = path.join(tmp, 'fora');
  fs.mkdirSync(path.join(root, 'sub'), { recursive: true }); fs.mkdirSync(outside);
  runner.mockClear(); clock = new Date('2026-12-12T10:00:00Z');
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

async function withAgent<T>(fn: (call: (method: string, p: string, body?: unknown, h?: Record<string, string>) => Promise<{ status: number; json: any }>) => Promise<T>, platform: NodeJS.Platform = 'darwin') {
  let port = 0;
  const app = createAgentApp({
    token: TOKEN, get port() { return port; }, allowedOrigins: ['http://localhost:5173'],
    config: { allowedRoots: [root], notesDir: notes, platform }, runner, now: () => clock, proposalTtlMs: 60_000,
  } as any);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  port = (server.address() as AddressInfo).port;
  const call = (method: string, p: string, body?: unknown, h: Record<string, string> = {}) =>
    new Promise<{ status: number; json: any }>((resolve, reject) => {
      const data = body === undefined ? undefined : JSON.stringify(body);
      const req = http.request({ host: '127.0.0.1', port, path: p, method, headers: { host: `127.0.0.1:${port}`, 'content-type': 'application/json', 'x-holodesk-token': TOKEN, ...h } }, (res) => {
        let buf = ''; res.on('data', (c) => (buf += c)); res.on('end', () => resolve({ status: res.statusCode!, json: buf ? JSON.parse(buf) : {} }));
      });
      req.on('error', reject); if (data) req.write(data); req.end();
    });
  try { return await fn(call); } finally { server.close(); }
}

describe('agente: acesso', () => {
  it('sem token ou com token errado -> 401', async () => withAgent(async (c) => {
    expect((await c('GET', '/status', undefined, { 'x-holodesk-token': '' })).status).toBe(401);
    expect((await c('GET', '/status', undefined, { 'x-holodesk-token': 'errado' })).status).toBe(401);
    expect((await c('GET', '/status')).status).toBe(200);
  }));
  it('origem de outro site -> 403 (anti CSRF) e host estranho -> 403 (anti DNS rebinding)', async () => withAgent(async (c) => {
    expect((await c('POST', '/propose', { action: 'open_url', args: { url: 'https://a.com' } }, { origin: 'https://site-malicioso.com' })).status).toBe(403);
    expect((await c('GET', '/status', undefined, { host: 'evil.example.com' })).status).toBe(403);
    expect((await c('GET', '/status', undefined, { origin: 'http://localhost:5173' })).status).toBe(200);
    expect(runner).not.toHaveBeenCalled();
  }));
});

describe('agente: propor ≠ executar', () => {
  it('propor não executa; confirmar executa UMA vez; segunda confirmação falha', async () => withAgent(async (c) => {
    const p = await c('POST', '/propose', { action: 'open_url', args: { url: 'https://exemplo.com/x' } });
    expect(p.status).toBe(200);
    expect(p.json.summary).toContain('https://exemplo.com/x');
    expect(runner).not.toHaveBeenCalled();
    expect((await c('POST', '/confirm', { proposalId: p.json.proposalId })).status).toBe(200);
    expect(runner).toHaveBeenCalledTimes(1);
    expect(runner).toHaveBeenCalledWith('open', ['https://exemplo.com/x']); // array, sem shell
    expect((await c('POST', '/confirm', { proposalId: p.json.proposalId })).status).toBe(404);
    expect(runner).toHaveBeenCalledTimes(1);
  }));
  it('proposta expira e rejeitar descarta', async () => withAgent(async (c) => {
    const a = await c('POST', '/propose', { action: 'open_url', args: { url: 'https://a.com' } });
    clock = new Date(clock.getTime() + 61_000);
    expect((await c('POST', '/confirm', { proposalId: a.json.proposalId })).status).toBe(410);
    const b = await c('POST', '/propose', { action: 'open_url', args: { url: 'https://a.com' } });
    await c('POST', '/reject', { proposalId: b.json.proposalId });
    expect((await c('POST', '/confirm', { proposalId: b.json.proposalId })).status).toBe(404);
    expect(runner).not.toHaveBeenCalled();
  }));
  it('PARAR cancela pendentes e bloqueia novas ações até retomar', async () => withAgent(async (c) => {
    const a = await c('POST', '/propose', { action: 'open_url', args: { url: 'https://a.com' } });
    await c('POST', '/stop');
    expect((await c('POST', '/confirm', { proposalId: a.json.proposalId })).status).toBe(423);
    expect((await c('POST', '/propose', { action: 'open_url', args: { url: 'https://a.com' } })).status).toBe(423);
    await c('POST', '/resume');
    expect((await c('POST', '/propose', { action: 'open_url', args: { url: 'https://a.com' } })).status).toBe(200);
    expect(runner).not.toHaveBeenCalled();
    const log = (await c('GET', '/log')).json.log.map((e: any) => e.event);
    expect(log).toContain('stopped'); expect(log).toContain('resumed');
  }));
  it('fora do macOS recusa abrir (não finge que funcionou)', async () => withAgent(async (c) => {
    const p = await c('POST', '/propose', { action: 'open_url', args: { url: 'https://a.com' } });
    expect((await c('POST', '/confirm', { proposalId: p.json.proposalId })).status).toBe(500);
    expect(runner).not.toHaveBeenCalled();
  }, 'linux'));
});

describe('agente: validação das ações', () => {
  const cfg = () => ({ allowedRoots: [root], notesDir: notes });
  it('só 3 ações; recusa shell, e-mail, desconhecidas e argumentos extras', () => {
    for (const n of ['run_shell', 'send_email', 'keystroke', 'delete_file', 42, undefined]) expect(validateAction(n, {}, cfg()).ok).toBe(false);
    expect(validateAction('open_url', { url: 'https://a.com', extra: 1 }, cfg()).ok).toBe(false);
  });
  it('open_url: só http(s), sem credenciais', () => {
    for (const u of ['file:///etc/passwd', 'javascript:alert(1)', 'ssh://x', 'https://user:pw@a.com', 'não é url', 5]) expect(validateAction('open_url', { url: u }, cfg()).ok).toBe(false);
    expect(validateAction('open_url', { url: 'http://localhost:3000' }, cfg()).ok).toBe(true);
  });
  it('open_folder: dentro da raiz ok; fora, .., ~ e inexistente recusados', () => {
    expect(validateAction('open_folder', { path: path.join(root, 'sub') }, cfg()).ok).toBe(true);
    expect(validateAction('open_folder', { path: root }, cfg()).ok).toBe(true);
    expect(validateAction('open_folder', { path: outside }, cfg()).ok).toBe(false);
    expect(validateAction('open_folder', { path: path.join(root, '..', 'fora') }, cfg()).ok).toBe(false);
    expect(validateAction('open_folder', { path: '~' }, cfg()).ok).toBe(false);
    expect(validateAction('open_folder', { path: path.join(root, 'nao-existe') }, cfg()).ok).toBe(false);
  });
  it('open_folder: symlink que escapa da raiz é recusado', () => {
    fs.symlinkSync(outside, path.join(root, 'atalho'));
    expect(validateAction('open_folder', { path: path.join(root, 'atalho') }, cfg()).ok).toBe(false);
  });
  it('create_note: nome sanitizado dentro de notesDir; limites de tamanho', () => {
    const v = validateAction('create_note', { title: '../../etc/Passwd Ação!', body: 'oi' }, cfg(), new Date('2026-12-12T10:00:00Z'));
    expect(v.ok && v.exec.kind === 'write' && v.exec.file).toBe(path.join(notes, '2026-12-12-etc-passwd-acao.md'));
    expect(slugify('!!!')).toBe('nota');
    expect(validateAction('create_note', { title: '', body: 'x' }, cfg()).ok).toBe(false);
    expect(validateAction('create_note', { title: 'a'.repeat(81), body: 'x' }, cfg()).ok).toBe(false);
    expect(validateAction('create_note', { title: 'a', body: 'x'.repeat(5001) }, cfg()).ok).toBe(false);
  });
  it('create_note: cria e NÃO sobrescreve nota existente', async () => withAgent(async (c) => {
    const body = { action: 'create_note', args: { title: 'Ideia', body: 'primeira' } };
    const p1 = await c('POST', '/propose', body);
    expect((await c('POST', '/confirm', { proposalId: p1.json.proposalId })).status).toBe(200);
    const file = path.join(notes, '2026-12-12-ideia.md');
    expect(fs.readFileSync(file, 'utf8')).toContain('primeira');
    const p2 = await c('POST', '/propose', { action: 'create_note', args: { title: 'Ideia', body: 'segunda' } });
    const r = await c('POST', '/confirm', { proposalId: p2.json.proposalId });
    expect(r.status).toBe(500); expect(r.json.error).toMatch(/sobrescrito/);
    expect(fs.readFileSync(file, 'utf8')).toContain('primeira');
  }));
});
