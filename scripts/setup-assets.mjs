// Copia o WASM do MediaPipe e baixa o modelo do Hand Landmarker para public/.
// Falhas aqui NÃO quebram o app: sem modelo, a câmera mostra aviso e mouse/teclado seguem funcionando.
import { cp, mkdir, access, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const wasmSrc = resolve(root, 'node_modules/@mediapipe/tasks-vision/wasm');
const wasmDst = resolve(root, 'public/mediapipe/wasm');
const modelDst = resolve(root, 'public/models/hand_landmarker.task');
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const exists = (p) => access(p).then(() => true, () => false);

try {
  if (await exists(wasmSrc)) {
    await mkdir(wasmDst, { recursive: true });
    await cp(wasmSrc, wasmDst, { recursive: true });
    console.log('[assets] WASM do MediaPipe copiado.');
  } else {
    console.warn('[assets] node_modules/@mediapipe/tasks-vision não encontrado; rode npm install.');
  }
} catch (e) {
  console.warn('[assets] falha ao copiar WASM:', e.message);
}

if (await exists(modelDst)) {
  console.log('[assets] Modelo já existe.');
} else {
  try {
    const res = await fetch(MODEL_URL);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    await mkdir(dirname(modelDst), { recursive: true });
    await writeFile(modelDst, Buffer.from(await res.arrayBuffer()));
    console.log('[assets] Modelo hand_landmarker.task baixado.');
  } catch (e) {
    console.warn(
      '[assets] Não consegui baixar o modelo (' + e.message + '). ' +
        'Baixe manualmente de ' + MODEL_URL + ' para public/models/hand_landmarker.task. ' +
        'O app funciona sem câmera.'
    );
  }
}
