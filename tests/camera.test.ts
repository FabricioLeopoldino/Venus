import { describe, expect, it, vi } from 'vitest';
import { startCamera, stopCamera } from '../src/camera/camera';

const err = (name: string) => Object.assign(new Error(name), { name });

describe('startCamera', () => {
  it('permissão negada: não lança, explica e não deixa stream', async () => {
    const getUserMedia = vi.fn().mockRejectedValue(err('NotAllowedError'));
    const r = await startCamera({ mediaDevices: { getUserMedia }, isSecureContext: true });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reason).toBe('denied');
      expect(r.message).toMatch(/mouse e teclado/);
    }
  });
  it('pede só vídeo, sem áudio', async () => {
    const stream = { getTracks: () => [] } as unknown as MediaStream;
    const getUserMedia = vi.fn().mockResolvedValue(stream);
    const r = await startCamera({ mediaDevices: { getUserMedia }, isSecureContext: true });
    expect(r.ok).toBe(true);
    expect(getUserMedia.mock.calls[0][0].audio).toBe(false);
    expect(getUserMedia.mock.calls[0][0].video).toBeTruthy();
  });
  it('sem webcam, sem suporte e contexto inseguro viram mensagens, não exceções', async () => {
    const nf = await startCamera({ mediaDevices: { getUserMedia: vi.fn().mockRejectedValue(err('NotFoundError')) }, isSecureContext: true });
    expect(nf.ok === false && nf.reason).toBe('no-device');
    const un = await startCamera({ mediaDevices: undefined, isSecureContext: true });
    expect(un.ok === false && un.reason).toBe('unsupported');
    const getUserMedia = vi.fn();
    const ins = await startCamera({ mediaDevices: { getUserMedia }, isSecureContext: false });
    expect(ins.ok === false && ins.reason).toBe('insecure');
    expect(getUserMedia).not.toHaveBeenCalled();
  });
  it('stopCamera para todas as tracks', () => {
    const stops = [vi.fn(), vi.fn()];
    const stream = { getTracks: () => stops.map((stop) => ({ stop })) } as unknown as MediaStream;
    stopCamera(stream);
    stops.forEach((s) => expect(s).toHaveBeenCalledTimes(1));
    expect(() => stopCamera(null)).not.toThrow();
  });
});
