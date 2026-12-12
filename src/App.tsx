import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { STATUS_LABEL, type ListFilters, type Project, type ProjectStatus, type SourceMeta } from '../shared/types';
import { api, askAssistant, type ServerStatus } from './api';
import { AgentPanel } from './components/AgentPanel';
import { Avatar } from './components/Avatar';
import { Card } from './components/Card';
import { ChatPanel, type ChatMsg } from './components/ChatPanel';
import { DetailPanel } from './components/DetailPanel';
import type { GestureHandlers } from './gesture/controller';
import { hitTest, type Point, type Size } from './gesture/geometry';
import { CARD_H, CARD_W, clampPosition, clearLayout, columnX, defaultLayout, loadLayout, saveLayout, type Layout } from './store/layout';
import { lookFromPointer, moodFor } from './avatar/expression';
import { useHandControl } from './useHandControl';
import { MIC_NOTICE, createListener, createSpeaker } from './voice/voice';

type Dash =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; projects: Project[]; meta: SourceMeta; loadedAt: Date };

const GESTURE_LABEL: Record<string, string> = {
  'no-hand': 'sem mão', pointing: 'apontando', 'pinch-started': 'pinça iniciada', dragging: 'arrastando', released: 'solto', cancelled: 'cancelado',
};
const SESSION_ID = 'sess-' + Math.random().toString(36).slice(2, 12);

export function App() {
  const [server, setServer] = useState<ServerStatus | null>(null);
  const [dash, setDash] = useState<Dash>({ state: 'loading' });
  const [saved, setSaved] = useState<Layout>(() => loadLayout());
  const [stage, setStage] = useState<Size>({ width: 900, height: 600 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Project | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [grabbedId, setGrabbedId] = useState<string | null>(null);
  const [dragPos, setDragPos] = useState<{ id: string; pos: Point } | null>(null);
  const [zOrder, setZOrder] = useState<string[]>([]);
  const [highlight, setHighlight] = useState<string[]>([]);
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [replyAloud, setReplyAloud] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [insights, setInsights] = useState<{ id: string; projectId: string; severity: 'warn' | 'info'; text: string }[]>([]);
  const [agentOpen, setAgentOpen] = useState(false);
  const [evModal, setEvModal] = useState<{ label: string; text: string } | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const speaker = useRef(createSpeaker({ onStart: () => setSpeaking(true), onEnd: () => setSpeaking(false) }));
  const listener = useRef(createListener());
  const replyAloudRef = useRef(false);
  replyAloudRef.current = replyAloud;
  const selectedRef = useRef<string | null>(null);
  const handlersRef = useRef<GestureHandlers>(null as unknown as GestureHandlers);

  const projects = dash.state === 'ready' ? dash.projects : [];
  const origin = dash.state === 'ready' ? dash.meta.origin : 'DEMO';

  // ---- dados --------------------------------------------------------------
  /** loadDashboard(filters): carregando / vazio / erro + origem e horário. */
  const loadDashboard = useCallback(async (filters: ListFilters = {}) => {
    setDash((d) => (d.state === 'ready' ? d : { state: 'loading' }));
    try {
      const r = await api.projects(filters);
      setDash({ state: 'ready', projects: r.projects, meta: r.meta, loadedAt: new Date() });
    } catch (e) {
      setDash({ state: 'error', message: (e as Error).message });
    }
  }, []);

  useEffect(() => {
    loadDashboard();
    api.status().then(setServer).catch(() => setServer(null));
  }, [loadDashboard]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setStage({ width: el.clientWidth, height: el.clientHeight }));
    ro.observe(el);
    setStage({ width: el.clientWidth, height: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // ---- layout -------------------------------------------------------------
  const positions = useMemo(() => {
    const def = defaultLayout(projects, stage);
    const out: Layout = {};
    for (const p of projects) out[p.id] = clampPosition(saved[p.id] ?? def[p.id], stage);
    return out;
  }, [projects, saved, stage]);

  const raise = (id: string) => setZOrder((z) => [...z.filter((x) => x !== id), id]);
  const zOf = (id: string) => 10 + zOrder.indexOf(id) + (zOrder.includes(id) ? 1 : 0) + (id === grabbedId ? 1000 : 0) + (id === hoverId ? 500 : 0);

  /** moveCard: só posição visual local; não toca nos dados do Tracker. */
  const moveCard = useCallback((id: string, pos: Point) => {
    const c = clampPosition(pos, stage);
    setSaved((s) => { const n = { ...s, [id]: c }; saveLayout(n); return n; });
    setDragPos(null); setGrabbedId(null);
    raise(id);
  }, [stage]);

  const resetLayout = () => { clearLayout(); setSaved({}); setZOrder([]); };

  // ---- cartões ------------------------------------------------------------
  /** openCard: abre os detalhes do cartão certo e move o foco para o painel. */
  const openCard = useCallback(async (id: string) => {
    selectedRef.current = id;
    setSelectedId(id); raise(id);
    const local = projects.find((p) => p.id === id) ?? null;
    setDetail(local);
    try {
      const full = (await api.project(id)).project;
      if (selectedRef.current === id) setDetail(full); // ignora resposta de cartão já fechado/trocado
    } catch { /* mantém os dados da lista */ }
  }, [projects]);

  useEffect(() => { if (detail) panelRef.current?.focus(); }, [detail?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /** closeCard: fecha e devolve o foco ao cartão. */
  const closeCard = useCallback(() => {
    const id = selectedId;
    selectedRef.current = null;
    setSelectedId(null); setDetail(null);
    if (id) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-card-id="${id}"]`)?.focus());
  }, [selectedId]);

  /** openEvidence: só evidências devolvidas pela fonte; clique explícito. DEMO abre texto fictício no app. */
  const openEvidence = useCallback((projectId: string, evidenceId: string) => {
    const ev = projects.find((p) => p.id === projectId)?.evidence.find((e) => e.id === evidenceId);
    if (!ev) return;
    if (origin === 'LIVE' && ev.url && /^https?:\/\//i.test(ev.url)) {
      window.open(ev.url, '_blank', 'noopener,noreferrer');
      return;
    }
    setEvModal({ label: ev.label, text: ev.demoText ?? 'Sem conteúdo disponível para esta evidência.' });
  }, [projects, origin]);

  // ---- gestos -------------------------------------------------------------
  const rects = () => projects.map((p) => {
    const pos = (dragPos?.id === p.id ? dragPos.pos : positions[p.id]) ?? { x: 0, y: 0 };
    return { id: p.id, rect: { left: pos.x, top: pos.y, width: CARD_W, height: CARD_H }, z: zOf(p.id) };
  });
  handlersRef.current = {
    hitTest: (pt) => hitTest(pt, rects()),
    getCardRect: (id) => rects().find((r) => r.id === id)?.rect ?? null,
    onHover: setHoverId,
    onGrab: (id) => { setGrabbedId(id); raise(id); },
    onDragMove: (id, pos) => setDragPos({ id, pos: clampPosition(pos, stage) }),
    onDrop: (id, pos) => moveCard(id, pos),
    onOpen: (id) => openCard(id),
    onCancel: () => { setDragPos(null); setGrabbedId(null); }, // restaura a posição anterior
  };
  /** Olhar do avatar: segue a mão (se a câmera estiver ligada) ou o mouse. Via ref: sem re-render. */
  const lookRef = useRef({ x: 0, y: 0 });
  const setLookFrom = useCallback((pt: { x: number; y: number } | null) => {
    const r = document.querySelector('.avatar')?.getBoundingClientRect();
    lookRef.current = r ? lookFromPointer(pt, { x: r.left + r.width / 2, y: r.top + r.height / 2 }) : { x: 0, y: 0 };
  }, []);
  const hand = useHandControl({ stageRef, videoRef, cursorRef, handlers: handlersRef, onPointer: setLookFrom });
  useEffect(() => {
    const move = (e: PointerEvent) => { if (hand.status !== 'on') setLookFrom({ x: e.clientX, y: e.clientY }); };
    window.addEventListener('pointermove', move);
    return () => window.removeEventListener('pointermove', move);
  }, [hand.status, setLookFrom]);

  useEffect(() => { api.insights().then((r) => setInsights(r.insights)).catch(() => setInsights([])); }, [dash]);

  useEffect(() => {
    const cancel = () => hand.cancelGesture('mouse/teclado');
    window.addEventListener('pointerdown', cancel);
    window.addEventListener('keydown', cancel);
    return () => { window.removeEventListener('pointerdown', cancel); window.removeEventListener('keydown', cancel); };
  }, [hand.cancelGesture]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- mouse / teclado ------------------------------------------------------
  const mouseDrag = (id: string, pos: Point) => { setGrabbedId(id); setDragPos({ id, pos: clampPosition(pos, stage) }); };
  const nudge = (id: string, dx: number, dy: number) => { const p = positions[id]; if (p) moveCard(id, { x: p.x + dx, y: p.y + dy }); };
  const focusSibling = (id: string, dir: 1 | -1) => {
    const els = [...document.querySelectorAll<HTMLElement>('[data-card-id]')];
    const i = els.findIndex((e) => e.dataset.cardId === id);
    els[(i + dir + els.length) % els.length]?.focus();
  };

  // ---- chat -----------------------------------------------------------------
  const send = async (text: string) => {
    setMsgs((m) => [...m, { role: 'user', text }]); setBusy(true); setHighlight([]);
    try {
      const r = await askAssistant(text, SESSION_ID);
      const known = new Set(projects.map((p) => p.id));
      const ids = r.cardIds.filter((id) => known.has(id));
      setMsgs((m) => [...m, { role: 'assistant', text: r.text, data: { ...r, cardIds: ids } }]);
      setHighlight(ids);
      if (replyAloudRef.current) speaker.current.speak(r.text); // avatar só "fala" quando o áudio realmente começa
    } catch (e) {
      setMsgs((m) => [...m, { role: 'error', text: `Não consegui consultar o assistente (${(e as Error).message}). O painel continua funcionando.` }]);
    } finally { setBusy(false); }
  };

  /** Microfone opt-in: só abre após o clique; para a qualquer momento. */
  const toggleMic = () => {
    if (listening) { listener.current.stop(); return; }
    speaker.current.stop();
    setVoiceNote(MIC_NOTICE); setListening(true);
    listener.current.start({
      onResult: (t) => { setVoiceNote(null); send(t); },
      onEnd: () => setListening(false),
      onError: (m) => { setVoiceNote(m); setListening(false); },
    });
  };
  useEffect(() => () => { speaker.current.stop(); listener.current.stop(); }, []);

  const simulate = async (kind: 'advance' | 'reset') => {
    try { await (kind === 'advance' ? api.advanceDemo() : api.resetDemo()); } catch { /* ignore */ }
    loadDashboard();
  };

  const columns: ProjectStatus[] = ['pending', 'waiting', 'done'];
  const meta = dash.state === 'ready' ? dash.meta : null;

  return (
    <div className="app">
      <div className="stage" ref={stageRef}>
        <video ref={videoRef} className={`cam ${hand.status === 'on' ? 'on' : ''}`} muted playsInline aria-hidden="true" />
        <div className="stage-grid" />

        <header className="topbar">
          <h1>Holo<span>Desk</span></h1>
          <span className={`pill ${origin.toLowerCase()}`} title={meta?.note}>{origin === 'DEMO' ? 'DEMO · dados fictícios' : 'LIVE'}</span>
          {dash.state === 'ready' && <span className="muted small">{dash.meta.label} · fonte atualizada {new Date(dash.meta.updatedAt).toLocaleTimeString('pt-BR')} · carregado {dash.loadedAt.toLocaleTimeString('pt-BR')}</span>}
          <div className="spacer" />
          <button onClick={() => loadDashboard()}>Atualizar</button>
          <button onClick={resetLayout}>Restaurar disposição</button>
          <button onClick={() => setAgentOpen(true)}>Ações no Mac</button>
          {hand.status === 'on' || hand.status === 'starting'
            ? <button className="on" onClick={hand.stop}>Desligar câmera</button>
            : <button onClick={hand.start}>Ativar câmera</button>}
          {hand.status === 'on' && <span className="pill gesture" aria-live="polite">mão: {GESTURE_LABEL[hand.gesture]}</span>}
        </header>

        {hand.message && <div className="banner" role="status">{hand.message}</div>}
        {hand.status === 'starting' && <div className="banner" role="status">Iniciando câmera e rastreamento… (os quadros ficam só neste navegador)</div>}

        {dash.state === 'ready' && columns.map((s) => (
          <div key={s} className="col-title" style={{ left: columnX(s, stage), width: CARD_W }}>
            {STATUS_LABEL[s]} <b>{projects.filter((p) => p.status === s).length}</b>
          </div>
        ))}

        {dash.state === 'loading' && <div className="state">Carregando projetos…</div>}
        {dash.state === 'error' && (
          <div className="state error" role="alert">
            Não consegui carregar os projetos: {dash.message}
            <button onClick={() => loadDashboard()}>Tentar de novo</button>
          </div>
        )}
        {dash.state === 'ready' && projects.length === 0 && <div className="state">Nenhum projeto disponível.</div>}

        {projects.map((p) => {
          const pos = dragPos?.id === p.id ? dragPos.pos : positions[p.id];
          if (!pos) return null;
          return (
            <Card
              key={p.id} project={p} pos={pos} z={zOf(p.id)}
              tilt={((pos.x + CARD_W / 2) / Math.max(stage.width, 1) - 0.5) * -10}
              hovered={hoverId === p.id} grabbed={grabbedId === p.id} highlighted={highlight.includes(p.id)} selected={selectedId === p.id}
              onOpen={openCard} onDragMove={mouseDrag} onDrop={moveCard}
              onDragCancel={() => { setDragPos(null); setGrabbedId(null); }}
              onNudge={nudge} onFocusSibling={focusSibling}
            />
          );
        })}

        {detail && <DetailPanel ref={panelRef} project={detail} origin={origin} onClose={closeCard} onEvidence={openEvidence} />}
        <div ref={cursorRef} className="hand-cursor" style={{ display: 'none' }} aria-hidden="true" />
      </div>

      <aside className="dock">
        <Avatar lookRef={lookRef} mood={moodFor(insights.filter((i) => i.severity === 'warn').length, busy ? 'processing' : 'waiting')} state={speaking ? 'speaking' : listening ? 'listening' : busy ? 'processing' : 'waiting'} />
        {insights.length > 0 && (
          <section className="insights" aria-label="Sugestões">
            <small className="muted">Sugestões (só leitura, nenhuma ação automática)</small>
            <ul>{insights.map((i) => <li key={i.id}><button className={`link-btn ${i.severity}`} onClick={() => openCard(i.projectId)}>{i.text}</button></li>)}</ul>
          </section>
        )}
        {server?.canSimulate && (
          <div className="sim">
            <small className="muted">Simulação Candle (não é integração real; nenhum e-mail é enviado)</small>
            <div>
              <button onClick={() => simulate('advance')}>Simular próxima mensagem</button>
              <button onClick={() => simulate('reset')}>Reiniciar demo</button>
            </div>
          </div>
        )}
        <ChatPanel messages={msgs} busy={busy} projects={projects} onSend={send} onOpenCard={openCard} onEvidence={openEvidence}
          voice={{ micSupported: listener.current.supported, listening, speaking, replyAloud, note: voiceNote }}
          onMic={toggleMic} onToggleReply={() => { setReplyAloud((v) => !v); speaker.current.stop(); }} onStopSpeaking={() => speaker.current.stop()} />
        <small className="muted">Chat: {server?.chatMode ?? '—'} · Dados: {server?.dataOrigin ?? '—'}</small>
      </aside>

      {agentOpen && <AgentPanel onClose={() => setAgentOpen(false)} />}
      {evModal && (
        <div className="modal-back" onClick={() => setEvModal(null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-label={evModal.label} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && setEvModal(null)}>
            <h3>{evModal.label}</h3>
            <p>{evModal.text}</p>
            <button autoFocus onClick={() => setEvModal(null)}>Fechar</button>
          </div>
        </div>
      )}
    </div>
  );
}
