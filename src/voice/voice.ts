/** Voz opt-in. Resposta falada usa a síntese do navegador (local). Reconhecimento usa a Web Speech API. */

export function pickVoice(voices: { lang: string; name: string }[], lang = 'pt-BR') {
  const l = lang.toLowerCase();
  return voices.find((v) => v.lang.toLowerCase() === l) ?? voices.find((v) => v.lang.toLowerCase().startsWith(l.slice(0, 2))) ?? null;
}

/** Remove marcadores visuais que ficam estranhos falados. */
export function speakable(text: string): string {
  return text.replace(/[•*_`#]/g, '').replace(/\[[^\]]*\]/g, '').replace(/\s*\n\s*/g, '. ').replace(/\s+/g, ' ').trim();
}

export interface SpeakerDeps {
  synth?: { speak(u: any): void; cancel(): void; getVoices(): { lang: string; name: string }[] };
  makeUtterance?: (text: string) => any;
}

/** "Falando" só vale entre onstart e onend/onerror: quando há áudio de fato sendo reproduzido. */
export function createSpeaker(cb: { onStart(): void; onEnd(): void }, deps: SpeakerDeps = {}) {
  const synth = deps.synth ?? (typeof speechSynthesis !== 'undefined' ? speechSynthesis : undefined);
  const make = deps.makeUtterance ?? ((t: string) => new SpeechSynthesisUtterance(t));
  return {
    supported: !!synth,
    speak(text: string) {
      const t = speakable(text);
      if (!synth || !t) return;
      synth.cancel();
      const u = make(t);
      u.lang = 'pt-BR';
      const v = pickVoice(synth.getVoices(), 'pt-BR');
      if (v) u.voice = v;
      u.onstart = () => cb.onStart();
      u.onend = () => cb.onEnd();
      u.onerror = () => cb.onEnd();
      synth.speak(u);
    },
    stop() { synth?.cancel(); },
  };
}

export interface ListenerHandlers { onResult(text: string): void; onEnd(): void; onError(message: string): void }

/** Aviso exibido antes de ativar: no Chrome o reconhecimento envia o áudio a um serviço na nuvem. */
export const MIC_NOTICE = 'O reconhecimento de voz do navegador pode enviar o áudio a um serviço na nuvem (ex.: Google, no Chrome). Nada é gravado por este app.';

export function createListener(Ctor?: any) {
  const C = Ctor ?? (typeof window !== 'undefined' ? (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition : undefined);
  let rec: any = null;
  return {
    supported: !!C,
    start(h: ListenerHandlers) {
      if (!C) return h.onError('Este navegador não suporta reconhecimento de voz. Use o texto.');
      rec = new C();
      rec.lang = 'pt-BR'; rec.interimResults = false; rec.continuous = false;
      rec.onresult = (e: any) => { const t = e.results?.[0]?.[0]?.transcript; if (t) h.onResult(String(t)); };
      rec.onerror = (e: any) => h.onError(e?.error === 'not-allowed' ? 'Permissão do microfone negada. Use o texto.' : 'Não consegui ouvir. Tente de novo ou use o texto.');
      rec.onend = () => { rec = null; h.onEnd(); };
      rec.start();
    },
    stop() { try { rec?.stop(); } catch { /* ignore */ } },
  };
}
