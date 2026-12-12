import { forwardRef, useEffect } from 'react';
import { STATUS_LABEL, type Project } from '../../shared/types';

const NI = 'Não identificado';
const fmtDate = (s?: string) => (s ? new Date(s + (s.length === 10 ? 'T12:00:00' : '')).toLocaleDateString('pt-BR') : NI);

interface Props {
  project: Project;
  origin: 'DEMO' | 'LIVE';
  onClose(): void;
  onEvidence(projectId: string, evidenceId: string): void;
}

/** openCard move o foco para cá; closeCard (Esc/botão) devolve o foco ao cartão (feito no App). */
export const DetailPanel = forwardRef<HTMLElement, Props>(function DetailPanel({ project: p, origin, onClose, onEvidence }, ref) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <aside ref={ref} className="detail" role="dialog" aria-modal="false" aria-labelledby="detail-title" tabIndex={-1}>
      <header>
        <span className={`pill ${origin.toLowerCase()}`}>{origin === 'DEMO' ? 'DEMO' : 'LIVE'}</span>
        <button className="icon-btn" onClick={onClose} aria-label="Fechar detalhes (Esc)">✕</button>
      </header>
      <h2 id="detail-title">{p.title}</h2>
      <p className="muted">{STATUS_LABEL[p.status]}</p>
      <p>{p.summary ?? NI}</p>
      <dl className="detail-grid">
        <dt>Responsável</dt><dd>{p.owner ?? NI}</dd>
        <dt>Prazo</dt><dd>{fmtDate(p.dueDate)}</dd>
        <dt>Próximo passo</dt><dd>{p.nextStep ?? NI}</dd>
        <dt>Atualizado</dt><dd>{new Date(p.updatedAt).toLocaleString('pt-BR')}</dd>
      </dl>
      <h3>Evidências</h3>
      {p.evidence.length === 0 ? (
        <p className="muted">Nenhuma evidência disponível.</p>
      ) : (
        <ul className="evidence">
          {p.evidence.map((e) => (
            <li key={e.id}>
              <button className="link-btn" onClick={() => onEvidence(p.id, e.id)}>{e.label}</button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
});
