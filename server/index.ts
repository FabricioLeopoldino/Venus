import Anthropic from '@anthropic-ai/sdk';
import { createApp } from './app.js';
import { FixtureProjectSource } from './fixtureSource.js';
import { TrackerProjectSource } from './trackerSource.js';
import type { ProjectSource } from './projectSource.js';

// Configuração só por variáveis de ambiente (veja .env.example). Nunca vem do frontend.
try {
  process.loadEnvFile?.('.env');
} catch {
  /* .env é opcional */
}

const port = Number(process.env.PORT ?? 8787);
const chatMode = (process.env.CHAT_MODE ?? 'demo').toLowerCase() === 'live' ? 'LIVE' : 'DEMO';
const dataSource = (process.env.DATA_SOURCE ?? 'fixture').toLowerCase();

let fixture: FixtureProjectSource | undefined;
let source: ProjectSource;
if (dataSource === 'tracker') {
  source = new TrackerProjectSource(); // lança "pendente" até ser implementado
} else {
  fixture = new FixtureProjectSource();
  source = fixture;
}

let anthropic: Anthropic | undefined;
if (chatMode === 'LIVE') {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('CHAT_MODE=live exige ANTHROPIC_API_KEY no .env do servidor. Abortando.');
    process.exit(1);
  }
  anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
}

const app = createApp({ source, fixture, mode: chatMode, anthropic, model: process.env.ANTHROPIC_MODEL, assistantName: process.env.ASSISTANT_NAME });
app.listen(port, '127.0.0.1', () => {
  console.log(`[holodesk] API em http://127.0.0.1:${port}  chat=${chatMode}  dados=${fixture ? 'DEMO (fixture)' : dataSource}`);
});
