import type { Project } from '../shared/types.js';

export interface Insight {
  id: string;
  kind: 'stale-waiting' | 'overdue' | 'no-owner';
  projectId: string;
  severity: 'warn' | 'info';
  text: string;
}

export const STALE_DAYS = 3;
const DAY = 86_400_000;

/**
 * Sugestões PROATIVAS, só leitura: regras determinísticas sobre os campos dos cartões.
 * Sem IA, sem ação, sem efeito colateral. Só apontam o que já está nos dados.
 */
export function computeInsights(projects: Project[], now: Date): Insight[] {
  const out: Insight[] = [];
  const today = now.toISOString().slice(0, 10);
  for (const p of projects) {
    if (p.status === 'done') continue;
    if (p.status === 'waiting') {
      const days = Math.floor((now.getTime() - new Date(p.updatedAt).getTime()) / DAY);
      if (days >= STALE_DAYS) out.push({ id: `stale-waiting:${p.id}`, kind: 'stale-waiting', projectId: p.id, severity: 'warn', text: `“${p.title}” está aguardando resposta há ${days} dias.` });
    }
    if (p.dueDate && p.dueDate < today) out.push({ id: `overdue:${p.id}`, kind: 'overdue', projectId: p.id, severity: 'warn', text: `“${p.title}” passou do prazo (${p.dueDate}).` });
    if (!p.owner) out.push({ id: `no-owner:${p.id}`, kind: 'no-owner', projectId: p.id, severity: 'info', text: `“${p.title}” está sem responsável identificado.` });
  }
  return out;
}
