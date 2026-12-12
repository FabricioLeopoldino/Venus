import express from 'express';
import type { ChatDeps } from './chat.js';
import { ChatUpstreamError, ChatValidationError, handleChat } from './chat.js';
import type { FixtureProjectSource } from './fixtureSource.js';
import { computeInsights } from './insights.js';
import { executeTool } from './tools.js';

export interface AppDeps extends ChatDeps {
  /** Só existe com a fonte de demonstração; habilita o simulador do cenário Candle. */
  fixture?: FixtureProjectSource;
}

export function createApp(deps: AppDeps) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '8kb' }));

  app.get('/api/status', (_req, res) => {
    res.json({ chatMode: deps.mode, dataOrigin: deps.fixture ? 'DEMO' : 'LIVE', canSimulate: !!deps.fixture });
  });

  app.get('/api/projects', async (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    try {
      const r = await executeTool(deps.source, 'list_projects', status ? { status } : {});
      if (!r.ok) return res.status(400).json({ error: r.error });
      const { meta } = await deps.source.listProjects({ status: status as never });
      res.json({ projects: r.projects, meta });
    } catch {
      res.status(502).json({ error: 'Fonte de projetos indisponível.' });
    }
  });

  app.get('/api/insights', async (_req, res) => {
    try {
      const { projects } = await deps.source.listProjects();
      res.json({ insights: computeInsights(projects, new Date()) });
    } catch {
      res.status(502).json({ error: 'Fonte de projetos indisponível.' });
    }
  });

  app.get('/api/projects/:id', async (req, res) => {
    try {
      const r = await executeTool(deps.source, 'get_project', { projectId: req.params.id });
      if (!r.ok) return res.status(404).json({ error: r.error });
      res.json({ project: r.projects[0] });
    } catch {
      res.status(502).json({ error: 'Fonte de projetos indisponível.' });
    }
  });

  app.post('/api/chat', async (req, res) => {
    try {
      res.json(await handleChat(req.body, deps));
    } catch (e) {
      if (e instanceof ChatValidationError) return res.status(400).json({ error: e.message });
      if (e instanceof ChatUpstreamError) return res.status(502).json({ error: e.message });
      res.status(500).json({ error: 'Erro interno.' });
    }
  });

  // Simulação do cenário Candle (somente fixture). Não envia e-mail nem toca em nada externo.
  app.post('/api/demo/advance', (_req, res) => {
    if (!deps.fixture) return res.status(404).json({ error: 'Indisponível fora do modo demo.' });
    res.json({ stage: deps.fixture.advanceCandle() });
  });
  app.post('/api/demo/reset', (_req, res) => {
    if (!deps.fixture) return res.status(404).json({ error: 'Indisponível fora do modo demo.' });
    deps.fixture.reset();
    res.json({ stage: deps.fixture.getStage() });
  });

  return app;
}
