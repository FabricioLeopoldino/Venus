import { useEffect, useRef, useState } from 'react';

const BASE = 'http://127.0.0.1:8788';
type Kind = 'open_url' | 'open_folder' | 'create_note';
interface Proposal { proposalId: string; summary: string }
interface LogEntry { at: string; event: string; action?: string; detail?: string }

/**
 * Ações no Mac, SEMPRE com confirmação. O assistente (Claude) não tem acesso a isto:
 * só você, clicando aqui, propõe uma ação; ela só roda depois de "Confirmar".
 */
export function AgentPanel({ onClose }: { onClose(): void }) {
  const [token, setToken] = useState('');
  const [connected, setConnected] = useState<null | { halted: boolean; platform: string }>(null);
  const [kind, setKind] = useState<Kind>('open_url');
  const [f, setF] = useState({ url: '', path: '', title: '', body: '' });
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);

  const call = async (path: string, body?: unknown) => {
    const res = await fetch(BASE + path, {
      method: body === undefined && path !== '/stop' && path !== '/resume' ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', 'x-holodesk-token': token.trim() },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((j as { error?: string }).error ?? `HTTP ${res.status}`);
    return j;
  };
  const refresh = async () => { try { setLog((await call('/log')).log.slice(-8).reverse()); } catch { /* ignore */ } };

  const connect = async () => {
    setMsg(null);
    try { setConnected(await call('/status')); refresh(); }
    catch (e) { setConnected(null); setMsg(`Não conectou: ${(e as Error).message}. O agente está rodando (npm run agent) e o token é o do terminal?`); }
  };
  const args = () => (kind === 'open_url' ? { url: f.url } : kind === 'open_folder' ? { path: f.path } : { title: f.title, body: f.body });
  const propose = async () => {
    setMsg(null);
    try { setProposal(await call('/propose', { action: kind, args: args() })); } catch (e) { setMsg((e as Error).message); }
    refresh();
  };
  const confirm = async () => {
    if (!proposal) return;
    try { await call('/confirm', { proposalId: proposal.proposalId }); setMsg('Feito: ' + proposal.summary); } catch (e) { setMsg((e as Error).message); }
    setProposal(null); refresh();
  };
  const cancel = async () => { if (proposal) await call('/reject', { proposalId: proposal.proposalId }).catch(() => {}); setProposal(null); refresh(); };
  const stop = async () => { try { await call('/stop'); setProposal(null); setConnected((c) => c && { ...c, halted: true }); setMsg('Agente PARADO. Nada será executado até retomar.'); } catch (e) { setMsg((e as Error).message); } refresh(); };
  const resume = async () => { try { await call('/resume', {}); setConnected((c) => c && { ...c, halted: false }); setMsg(null); } catch (e) { setMsg((e as Error).message); } refresh(); };

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal agent" role="dialog" aria-modal="true" aria-label="Ações no computador" tabIndex={-1} ref={ref}
        onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <h3>Ações no computador (macOS)</h3>
        <p className="muted small">Só estas 3 ações existem e nenhuma roda sem o seu “Confirmar”. O assistente de chat não tem acesso a elas.</p>

        {!connected ? (
          <div className="agent-row">
            <input value={token} onChange={(e) => setToken(e.target.value)} placeholder="Token do terminal (npm run agent)" aria-label="Token do agente" type="password" />
            <button onClick={connect} disabled={!token.trim()}>Conectar</button>
          </div>
        ) : (
          <>
            <div className="agent-row">
              <span className={`pill ${connected.halted ? 'demo' : 'live'}`}>{connected.halted ? 'PARADO' : 'conectado'} · {connected.platform}</span>
              <div className="spacer" />
              {connected.halted ? <button onClick={resume}>Retomar</button> : <button className="danger" onClick={stop}>PARAR</button>}
            </div>
            {connected.platform !== 'darwin' && <p className="muted small">Fora do macOS as ações de abrir recusam executar.</p>}
            <label>Ação
              <select value={kind} onChange={(e) => { setKind(e.target.value as Kind); setProposal(null); }}>
                <option value="open_url">Abrir um site</option>
                <option value="open_folder">Abrir uma pasta (só as permitidas)</option>
                <option value="create_note">Criar uma nota (não sobrescreve)</option>
              </select>
            </label>
            {kind === 'open_url' && <input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://…" aria-label="URL" />}
            {kind === 'open_folder' && <input value={f.path} onChange={(e) => setF({ ...f, path: e.target.value })} placeholder="~/Documents/HoloDesk/…" aria-label="Pasta" />}
            {kind === 'create_note' && (
              <>
                <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Título" aria-label="Título" maxLength={80} />
                <textarea value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} placeholder="Texto" aria-label="Texto" rows={3} maxLength={5000} />
              </>
            )}
            {!proposal ? (
              <button onClick={propose} disabled={connected.halted}>Propor ação</button>
            ) : (
              <div className="proposal" role="alertdialog" aria-label="Confirmar ação">
                <b>Vai acontecer exatamente isto:</b>
                <p>{proposal.summary}</p>
                <button className="on" onClick={confirm}>Confirmar</button> <button onClick={cancel}>Cancelar</button>
              </div>
            )}
            {log.length > 0 && <ul className="agent-log">{log.map((l, i) => <li key={i}><span className="muted">{new Date(l.at).toLocaleTimeString('pt-BR')}</span> {l.event}{l.detail ? ` — ${l.detail}` : ''}</li>)}</ul>}
          </>
        )}
        {msg && <p role="status" className="small">{msg}</p>}
        <button onClick={onClose}>Fechar</button>
      </div>
    </div>
  );
}
