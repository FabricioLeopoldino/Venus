import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { validateAction, type AgentConfig, type Validated } from './actions.js';

export type Runner = (file: string, argv: string[]) => Promise<void>;

export interface AgentDeps {
  token: string;
  port: number;
  allowedOrigins: string[];
  config: AgentConfig;
  /** executa comandos SEM shell (execFile). Injetável para teste. */
  runner: Runner;
  now?: () => Date;
  proposalTtlMs?: number;
}

interface Proposal { id: string; action: string; summary: string; exec: Extract<Validated, { ok: true }>['exec']; expiresAt: number }
export interface LogEntry { at: string; event: 'proposed' | 'confirmed' | 'rejected' | 'executed' | 'failed' | 'stopped' | 'resumed'; action?: string; detail?: string }

const safeEq = (a: string, b: string) => {
  const A = Buffer.from(a), B = Buffer.from(b);
  return A.length === B.length && crypto.timingSafeEqual(A, B);
};

export function createAgentApp(d: AgentDeps) {
  const now = d.now ?? (() => new Date());
  const ttl = d.proposalTtlMs ?? 60_000;
  const proposals = new Map<string, Proposal>();
  const log: LogEntry[] = [];
  let halted = false;
  const rec = (e: Omit<LogEntry, 'at'>) => { log.push({ at: now().toISOString(), ...e }); if (log.length > 200) log.shift(); };

  const app = express();
  app.disable('x-powered-by');

  // 1) Host (anti DNS rebinding) e Origin (anti CSRF de outros sites) — antes de qualquer coisa.
  app.use((req, res, next) => {
    const host = req.headers.host ?? '';
    if (host !== `127.0.0.1:${d.port}` && host !== `localhost:${d.port}`) return res.status(403).json({ error: 'Host não permitido.' });
    const origin = req.headers.origin;
    if (origin !== undefined && !d.allowedOrigins.includes(origin)) return res.status(403).json({ error: 'Origem não permitida.' });
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'content-type, x-holodesk-token');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    }
    if (req.method === 'OPTIONS') return res.status(204).end();
    next();
  });
  app.use(express.json({ limit: '16kb' }));

  // 2) Token local.
  app.use((req, res, next) => {
    const t = req.header('x-holodesk-token');
    if (!t || !safeEq(t, d.token)) return res.status(401).json({ error: 'Token inválido.' });
    next();
  });

  app.get('/status', (_req, res) => res.json({ ok: true, halted, platform: d.config.platform ?? process.platform }));
  app.get('/log', (_req, res) => res.json({ log }));

  app.post('/propose', (req, res) => {
    if (halted) return res.status(423).json({ error: 'Agente parado. Retome manualmente.' });
    const { action, args } = (req.body ?? {}) as { action?: unknown; args?: unknown };
    const v = validateAction(action, args ?? {}, d.config, now());
    if (!v.ok) { rec({ event: 'rejected', action: String(action).slice(0, 30), detail: v.error }); return res.status(400).json({ error: v.error }); }
    const id = crypto.randomUUID();
    proposals.set(id, { id, action: String(action), summary: v.summary, exec: v.exec, expiresAt: now().getTime() + ttl });
    rec({ event: 'proposed', action: String(action), detail: v.summary });
    // NADA é executado aqui: só uma proposta que o usuário precisa confirmar.
    res.json({ proposalId: id, summary: v.summary, expiresInMs: ttl });
  });

  app.post('/confirm', async (req, res) => {
    if (halted) return res.status(423).json({ error: 'Agente parado.' });
    const id = (req.body as { proposalId?: unknown })?.proposalId;
    const p = typeof id === 'string' ? proposals.get(id) : undefined;
    if (!p) return res.status(404).json({ error: 'Proposta não encontrada (ou já usada).' });
    proposals.delete(p.id); // uso único
    if (now().getTime() > p.expiresAt) return res.status(410).json({ error: 'Proposta expirada.' });
    rec({ event: 'confirmed', action: p.action });
    try {
      if (p.exec.kind === 'command') {
        if ((d.config.platform ?? process.platform) !== 'darwin') throw new Error('Ações de abrir só estão implementadas para macOS.');
        await d.runner(p.exec.file, p.exec.argv);
      } else {
        fs.mkdirSync(path.dirname(p.exec.file), { recursive: true });
        fs.writeFileSync(p.exec.file, p.exec.content, { flag: 'wx' }); // falha se já existir: nunca sobrescreve
      }
      rec({ event: 'executed', action: p.action, detail: p.summary });
      res.json({ ok: true, summary: p.summary });
    } catch (e) {
      const msg = (e as { code?: string }).code === 'EEXIST' ? 'Já existe uma nota com esse nome; nada foi sobrescrito.' : 'Falha ao executar a ação.';
      rec({ event: 'failed', action: p.action, detail: msg });
      res.status(500).json({ error: msg });
    }
  });

  app.post('/reject', (req, res) => {
    const id = (req.body as { proposalId?: unknown })?.proposalId;
    if (typeof id === 'string' && proposals.delete(id)) rec({ event: 'rejected', detail: 'pelo usuário' });
    res.json({ ok: true });
  });

  /** Botão de parada: cancela tudo que está pendente e bloqueia novas ações. */
  app.post('/stop', (_req, res) => { halted = true; proposals.clear(); rec({ event: 'stopped' }); res.json({ halted }); });
  app.post('/resume', (_req, res) => { halted = false; rec({ event: 'resumed' }); res.json({ halted }); });

  return app;
}
