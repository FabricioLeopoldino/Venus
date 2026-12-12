export type ProjectStatus = 'pending' | 'waiting' | 'done';
export type DataOrigin = 'DEMO' | 'LIVE';

export const STATUS_LABEL: Record<ProjectStatus, string> = {
  pending: 'Pendentes',
  waiting: 'Aguardando resposta',
  done: 'Concluídos',
};

export interface Evidence {
  id: string;
  label: string;
  /** Em LIVE: URL http(s) devolvida pela fonte autorizada. Em DEMO: ausente. */
  url?: string;
  /** Em DEMO: texto fictício exibido dentro do app. */
  demoText?: string;
}

export interface Project {
  id: string; // estável
  title: string;
  summary?: string;
  status: ProjectStatus;
  owner?: string;
  dueDate?: string; // ISO yyyy-mm-dd
  nextStep?: string;
  evidence: Evidence[];
  updatedAt: string; // ISO
}

export interface SourceMeta {
  origin: DataOrigin;
  label: string;
  updatedAt: string;
  /** Aviso sobre estado da integração (ex.: "integração real pendente"). */
  note?: string;
}

export interface ProjectList {
  projects: Project[];
  meta: SourceMeta;
}

export interface ListFilters {
  status?: ProjectStatus;
}

export interface EvidenceRef {
  id: string;
  label: string;
  projectId: string;
}

export interface ChatRequest {
  sessionId: string;
  message: string;
}

export interface ChatResponse {
  mode: DataOrigin;
  text: string;
  cardIds: string[];
  evidence: EvidenceRef[];
  /** Ferramentas efetivamente consultadas (transparência). */
  consulted: string[];
  /** Presente se o backend não conseguiu consultar o Claude. */
  error?: string;
}
