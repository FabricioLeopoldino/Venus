import type { Project, ProjectStatus } from '../shared/types.js';
import type { ProjectSource } from './projectSource.js';

/**
 * Registro de capacidades. Para o assistente "fazer mais", adicione uma capacidade
 * aqui (nome, schema, validação, executor) — uma por vez, cada uma com risco declarado.
 * Hoje só existem capacidades de LEITURA. Capacidades de escrita/envio (e-mail, alterar
 * dados, ação física) NÃO existem e, quando forem criadas, devem exigir confirmação
 * explícita do usuário na UI antes de executar. Nunca expor banco genérico ou shell.
 */
export const CAPABILITY_RISK = { list_projects: 'read', get_project: 'read' } as const;

/** Única superfície que o Claude enxerga hoje. */
export const ALLOWED_TOOLS = ['list_projects', 'get_project'] as const;
export type ToolName = (typeof ALLOWED_TOOLS)[number];

const STATUSES: ProjectStatus[] = ['pending', 'waiting', 'done'];
const PROJECT_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

export const TOOL_DEFINITIONS = [
  {
    name: 'list_projects',
    description:
      'Lista os projetos/cartões autorizados do Project Tracker (somente leitura). Filtro opcional por status: pending (pendentes), waiting (aguardando resposta), done (concluídos).',
    input_schema: {
      type: 'object' as const,
      properties: { status: { type: 'string', enum: STATUSES, description: 'Status opcional.' } },
      additionalProperties: false,
    },
  },
  {
    name: 'get_project',
    description: 'Detalhes de um projeto autorizado pelo ID estável (somente leitura).',
    input_schema: {
      type: 'object' as const,
      properties: { projectId: { type: 'string', description: 'ID do projeto, ex.: prj-candle-barcode' } },
      required: ['projectId'],
      additionalProperties: false,
    },
  },
];

export type ToolResult =
  | { ok: true; name: ToolName; projects: Project[] }
  | { ok: false; error: string };

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Valida nome, argumentos e permissão ANTES de executar. Qualquer coisa fora do
 * contrato é recusada sem tocar na fonte.
 */
export async function executeTool(source: ProjectSource, name: unknown, input: unknown): Promise<ToolResult> {
  if (typeof name !== 'string' || !(ALLOWED_TOOLS as readonly string[]).includes(name)) {
    return { ok: false, error: `Ferramenta não permitida: ${String(name).slice(0, 40)}` };
  }
  const args = input ?? {};
  if (!isPlainObject(args)) return { ok: false, error: 'Argumentos inválidos.' };

  if (name === 'list_projects') {
    const extra = Object.keys(args).filter((k) => k !== 'status');
    if (extra.length) return { ok: false, error: `Argumento não permitido: ${extra[0]}` };
    const status = args.status;
    if (status !== undefined && !STATUSES.includes(status as ProjectStatus)) {
      return { ok: false, error: 'Status inválido.' };
    }
    const { projects } = await source.listProjects({ status: status as ProjectStatus | undefined });
    return { ok: true, name, projects };
  }

  // get_project
  const extra = Object.keys(args).filter((k) => k !== 'projectId');
  if (extra.length) return { ok: false, error: `Argumento não permitido: ${extra[0]}` };
  const id = args.projectId;
  if (typeof id !== 'string' || !PROJECT_ID_RE.test(id)) return { ok: false, error: 'projectId inválido.' };
  const project = await source.getProject(id);
  if (!project) return { ok: false, error: 'Projeto não existe ou não está disponível.' };
  return { ok: true, name: name as ToolName, projects: [project] };
}
