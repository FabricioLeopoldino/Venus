export type CameraResult =
  | { ok: true; stream: MediaStream }
  | { ok: false; reason: 'insecure' | 'unsupported' | 'denied' | 'no-device' | 'error'; message: string };

export interface CameraDeps {
  mediaDevices?: Pick<MediaDevices, 'getUserMedia'> | undefined;
  isSecureContext?: boolean;
}

/**
 * Só chamar a partir de um clique em "Ativar câmera". Pede vídeo (sem áudio).
 * Nunca lança: devolve o motivo em português para a UI explicar, e o app segue utilizável.
 */
export async function startCamera(deps: CameraDeps = {}): Promise<CameraResult> {
  const secure = deps.isSecureContext ?? (typeof window !== 'undefined' ? window.isSecureContext : false);
  const md = 'mediaDevices' in deps ? deps.mediaDevices : typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
  if (!secure) return { ok: false, reason: 'insecure', message: 'A câmera exige localhost ou HTTPS. Abra o app em http://localhost:5173.' };
  if (!md?.getUserMedia) return { ok: false, reason: 'unsupported', message: 'Este navegador não oferece acesso à câmera.' };
  try {
    const stream = await md.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false });
    return { ok: true, stream };
  } catch (e) {
    const name = (e as { name?: string })?.name;
    if (name === 'NotAllowedError' || name === 'SecurityError')
      return { ok: false, reason: 'denied', message: 'Permissão da câmera negada. Você pode continuar com mouse e teclado, ou liberar a câmera nas configurações do navegador.' };
    if (name === 'NotFoundError' || name === 'OverconstrainedError')
      return { ok: false, reason: 'no-device', message: 'Nenhuma webcam encontrada. Continue com mouse e teclado.' };
    return { ok: false, reason: 'error', message: 'Não foi possível iniciar a câmera. Continue com mouse e teclado.' };
  }
}

/** Para TODAS as tracks e solta o <video>. Idempotente. */
export function stopCamera(stream: MediaStream | null | undefined, video?: HTMLVideoElement | null) {
  stream?.getTracks().forEach((t) => t.stop());
  if (video) {
    video.pause();
    video.srcObject = null;
  }
}
