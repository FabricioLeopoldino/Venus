import type { ListFilters, Project, ProjectList } from '../shared/types.js';
import type { ProjectSource } from './projectSource.js';

/**
 * ADAPTADOR REAL DO PROJECT TRACKER, AINDA NÃO IMPLEMENTADO.
 *
 * O repositório estava vazio quando este app foi criado: não há API/exportação
 * autorizada do Tracker para reaproveitar, e não presumimos que o plugin do
 * Claude tenha API externa nem que exista acesso ao Outlook.
 *
 * Quando o dono do Tracker indicar a interface autorizada (arquivo de exportação, endpoint
 * ou MCP), implemente aqui, mantendo estas regras:
 *  - ler só projetos autorizados (allowlist de IDs/filtros no servidor);
 *  - IDs estáveis; campos ausentes ficam undefined (a UI mostra "Não identificado");
 *  - links de evidência vêm da fonte, nunca montados a partir de texto livre;
 *  - não ler a caixa inteira nem raspar a interface do Claude.
 */
export class TrackerProjectSource implements ProjectSource {
  async listProjects(_filters?: ListFilters): Promise<ProjectList> {
    throw new Error('TrackerProjectSource ainda não implementado (integração real pendente).');
  }
  async getProject(_id: string): Promise<Project | null> {
    throw new Error('TrackerProjectSource ainda não implementado (integração real pendente).');
  }
}
