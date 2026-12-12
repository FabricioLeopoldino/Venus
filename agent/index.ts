import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { createAgentApp } from './app.js';
import { defaultConfig } from './actions.js';

try { process.loadEnvFile?.('.env'); } catch { /* opcional */ }

const port = Number(process.env.AGENT_PORT ?? 8788);
const token = crypto.randomBytes(24).toString('hex'); // novo a cada início; nunca fica em arquivo
const config = defaultConfig();
const origins = (process.env.AGENT_ALLOWED_ORIGINS ?? 'http://localhost:5173,http://127.0.0.1:5173').split(',');

// execFile: argumentos em array, SEM shell.
const runner = (file: string, argv: string[]) =>
  new Promise<void>((resolve, reject) => execFile(file, argv, { timeout: 10_000 }, (err) => (err ? reject(err) : resolve())));

const app = createAgentApp({ token, port, allowedOrigins: origins, config, runner });
app.listen(port, '127.0.0.1', () => {
  console.log(`[agente] http://127.0.0.1:${port}  plataforma=${process.platform}`);
  console.log(`[agente] pastas permitidas: ${config.allowedRoots.join(', ')}`);
  console.log(`[agente] notas em: ${config.notesDir}`);
  console.log(`[agente] TOKEN desta sessão (cole no painel): ${token}`);
});
