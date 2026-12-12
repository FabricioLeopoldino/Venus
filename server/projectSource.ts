import type { ListFilters, Project, ProjectList } from '../shared/types.js';

/**
 * Contrato da fonte de projetos. O backend só enxerga projetos por aqui:
 * nada de acesso genérico a banco, caixa de e-mail ou shell.
 *
 * Implementações:
 *  - FixtureProjectSource (demo, sem rede, sem credenciais)
 *  - TrackerProjectSource  (PENDENTE: ver server/trackerSource.ts)
 */
export interface ProjectSource {
  listProjects(filters?: ListFilters): Promise<ProjectList>;
  /** null = não existe OU não está autorizado (indistinguível de propósito). */
  getProject(id: string): Promise<Project | null>;
}
