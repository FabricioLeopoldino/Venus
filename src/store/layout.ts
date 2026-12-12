import type { Project, ProjectStatus } from '../../shared/types';
import type { Point, Size } from '../gesture/geometry';
import { clamp } from '../gesture/geometry';

export const CARD_W = 250;
export const CARD_H = 150;
const GAP = 18;
const PAD = 24;
const TOP = 112; // espaço para os títulos de coluna
const KEY = 'holodesk.layout.v1';
const COLUMNS: ProjectStatus[] = ['pending', 'waiting', 'done'];

export type Layout = Record<string, Point>;

/** Mantém o cartão inteiro dentro da área visível. */
export function clampPosition(p: Point, stage: Size): Point {
  return {
    x: clamp(p.x, 0, Math.max(0, stage.width - CARD_W)),
    y: clamp(p.y, 0, Math.max(0, stage.height - CARD_H)),
  };
}

export function columnX(status: ProjectStatus, stage: Size): number {
  const colW = Math.max(CARD_W + GAP, (stage.width - 2 * PAD) / COLUMNS.length);
  return PAD + COLUMNS.indexOf(status) * colW;
}

/** Disposição padrão: uma coluna por status. */
export function defaultLayout(projects: Project[], stage: Size): Layout {
  const row: Record<string, number> = {};
  const out: Layout = {};
  for (const p of projects) {
    const r = (row[p.status] = (row[p.status] ?? -1) + 1);
    out[p.id] = clampPosition({ x: columnX(p.status, stage), y: TOP + r * (CARD_H + GAP) }, stage);
  }
  return out;
}

export function loadLayout(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): Layout {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return {};
    const data = JSON.parse(raw) as Layout;
    const out: Layout = {};
    for (const [id, p] of Object.entries(data)) {
      if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) out[id] = { x: p.x, y: p.y };
    }
    return out;
  } catch {
    return {};
  }
}

/** Só posições visuais, em chave separada. Nunca toca nos dados de negócio. */
export function saveLayout(layout: Layout, storage: Pick<Storage, 'setItem'> | undefined = safeStorage()) {
  try { storage?.setItem(KEY, JSON.stringify(layout)); } catch { /* sem storage: só perde a persistência */ }
}

export function clearLayout(storage: Pick<Storage, 'removeItem'> | undefined = safeStorage()) {
  try { storage?.removeItem(KEY); } catch { /* ignore */ }
}

function safeStorage(): Storage | undefined {
  try { return typeof localStorage !== 'undefined' ? localStorage : undefined; } catch { return undefined; }
}
