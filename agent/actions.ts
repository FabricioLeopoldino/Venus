import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Ações do agente local. Lista FECHADA: só estas três. Nada de shell, teclado/mouse virtual,
 * leitura de arquivos ou apagar/sobrescrever. Cada ação é validada aqui antes de ser proposta.
 */
export const ACTIONS = ['open_url', 'open_folder', 'create_note'] as const;
export type ActionName = (typeof ACTIONS)[number];

export interface AgentConfig {
  allowedRoots: string[]; // pastas que open_folder pode abrir
  notesDir: string; // onde create_note escreve
  platform?: NodeJS.Platform;
}

export type Validated =
  | { ok: true; summary: string; args: Record<string, unknown>; exec: { kind: 'command'; file: string; argv: string[] } | { kind: 'write'; file: string; content: string } }
  | { ok: false; error: string };

const fail = (error: string): Validated => ({ ok: false, error });
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function expandHome(p: string): string {
  return p === '~' ? os.homedir() : p.startsWith('~/') ? path.join(os.homedir(), p.slice(2)) : p;
}

export function defaultConfig(env: NodeJS.ProcessEnv = process.env): AgentConfig {
  const base = path.join(os.homedir(), 'Documents', 'HoloDesk');
  return {
    allowedRoots: (env.AGENT_ALLOWED_ROOTS ? env.AGENT_ALLOWED_ROOTS.split(path.delimiter) : [base]).map(expandHome),
    notesDir: expandHome(env.AGENT_NOTES_DIR ?? path.join(base, 'Notas')),
  };
}

function onlyKeys(a: Record<string, unknown>, keys: string[]): string | null {
  const extra = Object.keys(a).find((k) => !keys.includes(k));
  return extra ? `Argumento não permitido: ${extra}` : null;
}

export function slugify(title: string): string {
  const s = title.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50);
  return s || 'nota';
}

export function validateAction(name: unknown, args: unknown, cfg: AgentConfig, now = new Date()): Validated {
  if (typeof name !== 'string' || !(ACTIONS as readonly string[]).includes(name)) return fail('Ação não permitida.');
  if (!isObj(args)) return fail('Argumentos inválidos.');

  if (name === 'open_url') {
    const bad = onlyKeys(args, ['url']);
    if (bad) return fail(bad);
    if (typeof args.url !== 'string' || args.url.length > 2000) return fail('URL inválida.');
    let u: URL;
    try { u = new URL(args.url); } catch { return fail('URL inválida.'); }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return fail('Só http(s) é permitido.');
    if (u.username || u.password) return fail('URL com credenciais não é permitida.');
    return { ok: true, args: { url: u.href }, summary: `Abrir no navegador: ${u.href}`, exec: { kind: 'command', file: 'open', argv: [u.href] } };
  }

  if (name === 'open_folder') {
    const bad = onlyKeys(args, ['path']);
    if (bad) return fail(bad);
    if (typeof args.path !== 'string' || !args.path || args.path.length > 1000) return fail('Caminho inválido.');
    if (args.path.includes('\0')) return fail('Caminho inválido.');
    let real: string;
    try {
      real = fs.realpathSync(path.resolve(expandHome(args.path)));
      if (!fs.statSync(real).isDirectory()) return fail('Não é uma pasta.');
    } catch { return fail('Pasta não encontrada.'); }
    const roots = cfg.allowedRoots.flatMap((r) => { try { return [fs.realpathSync(r)]; } catch { return []; } });
    const inside = roots.some((r) => real === r || real.startsWith(r + path.sep));
    if (!inside) return fail('Pasta fora das pastas permitidas.');
    return { ok: true, args: { path: real }, summary: `Abrir a pasta no Finder: ${real}`, exec: { kind: 'command', file: 'open', argv: [real] } };
  }

  // create_note
  const bad = onlyKeys(args, ['title', 'body']);
  if (bad) return fail(bad);
  if (typeof args.title !== 'string' || !args.title.trim() || args.title.length > 80) return fail('Título inválido (1–80 caracteres).');
  if (typeof args.body !== 'string' || args.body.length > 5000) return fail('Texto inválido (máx. 5000 caracteres).');
  const date = now.toISOString().slice(0, 10);
  const file = path.join(cfg.notesDir, `${date}-${slugify(args.title)}.md`);
  const content = `# ${args.title.trim()}\n\n${args.body}\n`;
  return { ok: true, args: { title: args.title.trim(), body: args.body }, summary: `Criar a nota (sem sobrescrever): ${file}`, exec: { kind: 'write', file, content } };
}
