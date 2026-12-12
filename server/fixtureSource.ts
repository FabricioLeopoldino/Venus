import type { Evidence, ListFilters, Project, ProjectList, ProjectStatus } from '../shared/types.js';
import type { ProjectSource } from './projectSource.js';

const T0 = '2026-12-10T14:00:00.000Z';

function baseProjects(): Project[] {
  return [
    {
      id: 'prj-candle-lancamento',
      title: 'Candle — lançamento da linha',
      summary: 'Preparar o lançamento da linha Candle: arte, embalagem e cadastro dos produtos.',
      status: 'pending',
      owner: 'Você',
      dueDate: '2026-12-20',
      nextStep: 'Fechar a arte final da embalagem e cadastrar os produtos na loja.',
      evidence: [{ id: 'ev-candle-brief', label: 'Briefing Candle (fictício)', demoText: 'Briefing fictício: lançamento previsto para a semana do dia 20.' }],
      updatedAt: T0,
    },
    {
      id: 'prj-orcamento-embalagens',
      title: 'Orçamento de embalagens',
      summary: 'Cotação de caixas personalizadas com dois fornecedores.',
      status: 'waiting',
      owner: 'Marina',
      dueDate: '2026-12-15',
      nextStep: 'Cobrar o fornecedor B se não responder até quarta.',
      evidence: [{ id: 'ev-orc-1', label: 'Pedido de cotação enviado (fictício)', demoText: 'E-mail fictício: pedido de cotação enviado ao fornecedor B em 08/12.' }],
      updatedAt: '2026-12-08T17:30:00.000Z',
    },
    {
      id: 'prj-contrato-transportadora',
      title: 'Contrato da transportadora',
      summary: 'Revisão de cláusulas de prazo de entrega.',
      status: 'waiting',
      owner: 'Jurídico',
      // sem prazo e sem próximo passo: a UI deve mostrar "Não identificado"
      evidence: [],
      updatedAt: '2026-12-05T11:00:00.000Z',
    },
    {
      id: 'prj-site-loja',
      title: 'Ajustes do site da loja',
      summary: 'Corrigir banner da home e página de frete.',
      status: 'pending',
      owner: 'Rafa',
      dueDate: '2026-12-18',
      nextStep: 'Publicar o novo banner após aprovação.',
      evidence: [{ id: 'ev-site-1', label: 'Rascunho do banner (fictício)', demoText: 'Evidência fictícia: captura do rascunho do banner.' }],
      updatedAt: '2026-12-09T09:15:00.000Z',
    },
    {
      id: 'prj-catalogo-2026',
      title: 'Catálogo 2026',
      summary: 'Catálogo de produtos fechado e publicado.',
      status: 'done',
      owner: 'Marina',
      dueDate: '2026-12-01',
      nextStep: 'Nenhum: concluído.',
      evidence: [{ id: 'ev-cat-1', label: 'PDF publicado (fictício)', demoText: 'Evidência fictícia: catálogo publicado em 30/11.' }],
      updatedAt: '2026-12-01T18:00:00.000Z',
    },
  ];
}

/** Projeto existente na fonte, mas FORA da allowlist do app. Serve para provar a recusa. */
const RESTRICTED: Project = {
  id: 'prj-restrito-financeiro',
  title: 'Folha de pagamento (restrito)',
  summary: 'Não deve aparecer no painel nem para o Claude.',
  status: 'pending',
  evidence: [],
  updatedAt: T0,
};

export const CANDLE_BARCODE_KEY = 'candle-barcode';
export const CANDLE_BARCODE_ID = 'prj-candle-barcode';

export type CandleStage = 'initial' | 'requested' | 'sent';

export interface FixtureEvent {
  /** Chave de deduplicação: mesma tarefa = mesma chave, mesmo que chegue 2 mensagens. */
  dedupeKey: string;
  kind: 'request' | 'sent';
  evidence: Evidence;
  at: string;
}

/**
 * Fonte de demonstração. Sem rede, sem credenciais. Nada aqui é uma integração
 * validada com o Tracker/Outlook: o cenário Candle é SIMULADO.
 */
export class FixtureProjectSource implements ProjectSource {
  private projects = new Map<string, Project>();
  private hidden = new Map<string, Project>();
  private stage: CandleStage = 'initial';
  private seenKeys = new Map<string, string>(); // dedupeKey -> projectId
  private clock: () => Date;
  /** Efeitos colaterais externos disparados por este módulo. Deve ficar SEMPRE vazio. */
  readonly sideEffects: string[] = [];

  constructor(opts: { now?: () => Date } = {}) {
    this.clock = opts.now ?? (() => new Date());
    this.reset();
  }

  reset(): void {
    this.projects = new Map(baseProjects().map((p) => [p.id, p]));
    this.hidden = new Map([[RESTRICTED.id, structuredClone(RESTRICTED)]]);
    this.stage = 'initial';
    this.seenKeys.clear();
  }

  getStage(): CandleStage {
    return this.stage;
  }

  /** Avança o cenário Candle simulado: initial -> requested -> sent. */
  advanceCandle(): CandleStage {
    const now = this.clock().toISOString();
    if (this.stage === 'initial') {
      this.ingest({
        dedupeKey: CANDLE_BARCODE_KEY,
        kind: 'request',
        at: now,
        evidence: {
          id: 'ev-candle-barcode-req',
          label: 'Mensagem do Candle pedindo o barcode (simulada)',
          demoText: 'Mensagem SIMULADA: "Oi, pode mandar o código de barras (EAN) do Candle para cadastrarmos?"',
        },
      });
      this.stage = 'requested';
    } else if (this.stage === 'requested') {
      // Segunda mensagem sobre a MESMA tarefa. Mesmo se chegasse de novo, não duplica.
      this.ingest({
        dedupeKey: CANDLE_BARCODE_KEY,
        kind: 'sent',
        at: now,
        evidence: {
          id: 'ev-candle-barcode-sent',
          label: 'Atualização: barcode enviado (simulada)',
          demoText: 'Atualização SIMULADA: "Barcode enviado ao Candle." Nenhum e-mail foi disparado pelo app.',
        },
      });
      this.stage = 'sent';
    }
    return this.stage;
  }

  /**
   * Upsert por dedupeKey: cria a pendência no primeiro evento; eventos seguintes
   * atualizam a MESMA tarefa. Nunca envia e-mail nem aciona nada externo.
   */
  ingest(ev: FixtureEvent): Project {
    const existingId = this.seenKeys.get(ev.dedupeKey);
    if (!existingId) {
      const p: Project = {
        id: ev.dedupeKey === CANDLE_BARCODE_KEY ? CANDLE_BARCODE_ID : `prj-${ev.dedupeKey}`,
        title: 'Candle — enviar código de barras',
        summary: 'O Candle pediu o código de barras (EAN) do produto para cadastro.',
        status: ev.kind === 'sent' ? 'done' : 'pending',
        owner: 'Você',
        nextStep: ev.kind === 'sent' ? 'Nenhum: barcode enviado.' : 'Enviar o código de barras (EAN) ao Candle.',
        evidence: [ev.evidence],
        updatedAt: ev.at,
      };
      this.projects.set(p.id, p);
      this.seenKeys.set(ev.dedupeKey, p.id);
      return p;
    }
    const cur = this.projects.get(existingId)!;
    const next: Project = { ...cur, updatedAt: ev.at };
    if (!cur.evidence.some((e) => e.id === ev.evidence.id)) next.evidence = [...cur.evidence, ev.evidence];
    if (ev.kind === 'sent') {
      next.status = 'done';
      next.nextStep = 'Nenhum: barcode enviado.';
    }
    this.projects.set(existingId, next);
    return next;
  }

  async listProjects(filters: ListFilters = {}): Promise<ProjectList> {
    const status: ProjectStatus | undefined = filters.status;
    const projects = [...this.projects.values()]
      .filter((p) => !status || p.status === status)
      .map((p) => structuredClone(p));
    return {
      projects,
      meta: {
        origin: 'DEMO',
        label: 'Dados de demonstração (fixture)',
        updatedAt: this.clock().toISOString(),
        note: 'Integração real com o Project Tracker pendente.',
      },
    };
  }

  async getProject(id: string): Promise<Project | null> {
    const p = this.projects.get(id); // só a allowlist: `hidden` nunca é consultado
    return p ? structuredClone(p) : null;
  }
}
