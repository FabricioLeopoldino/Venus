import { useState, type FormEvent } from 'react';
import type { ChatResponse, Project } from '../../shared/types';

export interface ChatMsg { role: 'user' | 'assistant' | 'error'; text: string; data?: ChatResponse }

interface Props {
  messages: ChatMsg[];
  busy: boolean;
  projects: Project[];
  onSend(text: string): void;
  onOpenCard(id: string): void;
  onEvidence(projectId: string, evidenceId: string): void;
  voice: { micSupported: boolean; listening: boolean; speaking: boolean; replyAloud: boolean; note: string | null };
  onMic(): void;
  onToggleReply(): void;
  onStopSpeaking(): void;
}

/** renderAssistantAnswer: texto + cartões destacados (só IDs que existem no painel) + fontes. */
export function ChatPanel({ messages, busy, projects, onSend, onOpenCard, onEvidence, voice, onMic, onToggleReply, onStopSpeaking }: Props) {
  const [text, setText] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || busy) return;
    setText('');
    onSend(t);
  };
  const title = (id: string) => projects.find((p) => p.id === id)?.title;
  return (
    <section className="chat" aria-label="Assistente">
      <div className="chat-log" role="log" aria-live="polite">
        {messages.length === 0 && <p className="muted">Pergunte: “O que tá esperando resposta?” ou “Qual o próximo passo do Candle?”</p>}
        {messages.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            {m.role === 'assistant' && m.data && <span className={`pill ${m.data.mode.toLowerCase()}`}>{m.data.mode}</span>}
            <p style={{ whiteSpace: 'pre-line' }}>{m.text}</p>
            {m.data && m.data.cardIds.length > 0 && (
              <div className="chips" aria-label="Cartões citados">
                {m.data.cardIds.filter((id) => title(id)).map((id) => (
                  <button key={id} className="chip" onClick={() => onOpenCard(id)}>{title(id)}</button>
                ))}
              </div>
            )}
            {m.data && m.data.evidence.length > 0 && (
              <div className="chips" aria-label="Fontes consultadas">
                {m.data.evidence.map((e) => (
                  <button key={e.id} className="chip src" onClick={() => onEvidence(e.projectId, e.id)}>↗ {e.label}</button>
                ))}
              </div>
            )}
            {m.data && m.data.consulted.length > 0 && <small className="muted">Consultado: {m.data.consulted.join(', ')}</small>}
          </div>
        ))}
        {busy && <p className="muted">Consultando…</p>}
      </div>
      {voice.note && <p className="muted small voice-note" role="status">{voice.note}</p>}
      <div className="voice-bar">
        <label><input type="checkbox" checked={voice.replyAloud} onChange={onToggleReply} /> Responder em voz</label>
        {voice.speaking && <button onClick={onStopSpeaking}>Parar voz</button>}
      </div>
      <form onSubmit={submit} className="chat-form">
        <button type="button" onClick={onMic} disabled={!voice.micSupported} aria-pressed={voice.listening} title={voice.micSupported ? 'Falar (opt-in)' : 'Sem suporte a voz neste navegador'} className={voice.listening ? 'on' : ''}>{voice.listening ? '● Ouvindo' : '🎤'}</button>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Pergunte sobre os projetos…" maxLength={1000} aria-label="Mensagem para o assistente" />
        <button type="submit" disabled={busy || !text.trim()}>Enviar</button>
      </form>
    </section>
  );
}
