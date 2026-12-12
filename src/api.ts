import type { ChatResponse, ListFilters, Project, ProjectList } from '../shared/types';

export interface ServerStatus { chatMode: 'DEMO' | 'LIVE'; dataOrigin: 'DEMO' | 'LIVE'; canSimulate: boolean }

async function json<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
  return body as T;
}

export const api = {
  status: () => fetch('/api/status').then(json<ServerStatus>),
  projects: (f: ListFilters = {}) => fetch('/api/projects' + (f.status ? `?status=${f.status}` : '')).then(json<ProjectList>),
  project: (id: string) => fetch(`/api/projects/${encodeURIComponent(id)}`).then(json<{ project: Project }>),
  insights: () => fetch('/api/insights').then(json<{ insights: { id: string; kind: string; projectId: string; severity: 'warn' | 'info'; text: string }[] }>),
  chat: (sessionId: string, message: string) =>
    fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId, message }) }).then(json<ChatResponse>),
  advanceDemo: () => fetch('/api/demo/advance', { method: 'POST' }).then(json<{ stage: string }>),
  resetDemo: () => fetch('/api/demo/reset', { method: 'POST' }).then(json<{ stage: string }>),
};

/** askAssistant: o frontend só envia texto + id de sessão. Nunca chave, e-mail ou quadros da webcam. */
export const askAssistant = (message: string, sessionId: string) => api.chat(sessionId, message);
