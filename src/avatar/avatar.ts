export type AvatarState = 'waiting' | 'listening' | 'processing' | 'speaking';

import { blinkAmount, mouthOpenness, nextBlinkAt, type Mood } from './expression';

export interface AvatarHandle {
  setAvatarState(s: AvatarState): void;
  /** olhar normalizado -1..1 (segue a mão/mouse) */
  setLook(x: number, y: number): void;
  setMood(m: Mood): void;
  /** true quando está mostrando o placeholder (sem .glb ou sem WebGL) */
  readonly placeholder: boolean;
  dispose(): void;
}

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

/**
 * loadAvatar(url): tenta carregar um .glb com GLTFLoader. Se o arquivo faltar ou
 * o WebGL falhar, devolve null e a UI mostra um placeholder em CSS.
 * Use um modelo genérico até haver aprovação para usar um rosto real.
 */
export async function loadAvatar(canvas: HTMLCanvasElement, url?: string): Promise<AvatarHandle | null> {
  if (!hasWebGL()) return null;
  try {
    const THREE = await import('three');
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    const w = canvas.clientWidth || 200, h = canvas.clientHeight || 200;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, w / h, 0.1, 50);
    camera.position.set(0, 0, 4);
    scene.add(new THREE.AmbientLight(0x88aacc, 1.2));
    const key = new THREE.DirectionalLight(0x66ddff, 2);
    key.position.set(2, 3, 4);
    scene.add(key);

    let model: import('three').Object3D | null = null;
    let usingPlaceholder = true;
    if (url) {
      try {
        const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
        const gltf = await new GLTFLoader().loadAsync(url);
        model = gltf.scene;
        usingPlaceholder = false;
      } catch {
        model = null; // arquivo faltando/corrompido -> placeholder
      }
    }
    // Rosto-placeholder estilizado (sem .glb): cabeça em malha, olhos que seguem o olhar, piscar e boca.
    let eyeL: import('three').Object3D | null = null, eyeR: import('three').Object3D | null = null, mouth: import('three').Object3D | null = null;
    if (!model) {
      const g = new THREE.Group();
      const cyan = (o = 1) => new THREE.MeshBasicMaterial({ color: 0x59e0ff, transparent: true, opacity: o });
      g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ color: 0x59e0ff, wireframe: true, transparent: true, opacity: 0.35 })));
      const mkEye = (x: number) => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 16), cyan()); e.position.set(x, 0.18, 0.88); g.add(e); return e; };
      eyeL = mkEye(-0.35); eyeR = mkEye(0.35);
      mouth = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.05), cyan()); mouth.position.set(0, -0.35, 0.9); g.add(mouth);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.015, 8, 80), cyan()); ring.rotation.x = Math.PI / 2.4; g.add(ring);
      model = g;
    }
    scene.add(model);

    let state: AvatarState = 'waiting';
    let mood: Mood = 'neutral';
    const look = { x: 0, y: 0 };
    let raf = 0, disposed = false, blinkAt = nextBlinkAt(0), blinkStart = -1;
    const clock = new THREE.Clock();
    // glb com morph targets estilo ARKit (mouthOpen, eyeBlinkLeft/Right), se existirem
    const morphMeshes: any[] = [];
    model.traverse((o: any) => { if (o.morphTargetDictionary) morphMeshes.push(o); });
    const setMorph = (name: string, v: number) => morphMeshes.forEach((m) => { const i = m.morphTargetDictionary[name]; if (i !== undefined) m.morphTargetInfluences[i] = v; });
    const loop = () => {
      if (disposed) return;
      const t = clock.getElapsedTime();
      if (t >= blinkAt) { blinkStart = t; blinkAt = nextBlinkAt(t); }
      const blink = blinkAmount(t, blinkStart);
      const mouthOpen = mouthOpenness(state, t);
      const m = model!;
      if (usingPlaceholder) {
        m.rotation.y += (look.x * 0.5 - m.rotation.y) * 0.1; // cabeça acompanha o olhar
        m.rotation.x += (look.y * 0.3 - m.rotation.x) * 0.1;
        for (const e of [eyeL, eyeR]) if (e) { e.position.x += ((e === eyeL ? -0.35 : 0.35) + look.x * 0.08 - e.position.x) * 0.2; e.scale.y = Math.max(0.08, 1 - blink); }
        if (mouth) { mouth.scale.y = 1 + mouthOpen * 8; mouth.rotation.z = mood === 'happy' ? 0.08 : mood === 'concerned' ? -0.08 : 0; }
        const pulse = state === 'processing' ? 1 + Math.sin(t * 6) * 0.03 : state === 'listening' ? 1.04 : 1;
        m.scale.setScalar(pulse);
      } else {
        m.rotation.y += (look.x * 0.4 - m.rotation.y) * 0.1;
        setMorph('mouthOpen', mouthOpen); setMorph('eyeBlinkLeft', blink); setMorph('eyeBlinkRight', blink);
        setMorph('mouthSmile', mood === 'happy' ? 0.5 : 0);
      }
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    loop();
    return {
      setAvatarState(s) { state = s; },
      setLook(x, y) { look.x = x; look.y = y; },
      setMood(m) { mood = m; },
      get placeholder() { return usingPlaceholder; },
      dispose() { disposed = true; cancelAnimationFrame(raf); renderer.dispose(); },
    };
  } catch {
    return null;
  }
}
