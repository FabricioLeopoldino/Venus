export type AvatarState = 'waiting' | 'listening' | 'processing' | 'speaking';

export interface AvatarHandle {
  setAvatarState(s: AvatarState): void;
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
    if (!model) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x59e0ff, wireframe: true, transparent: true, opacity: 0.8 })));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.015, 8, 80), new THREE.MeshBasicMaterial({ color: 0x59e0ff }));
      ring.rotation.x = Math.PI / 2.4;
      g.add(ring);
      model = g;
    }
    scene.add(model);

    let state: AvatarState = 'waiting';
    let raf = 0, disposed = false;
    const clock = new THREE.Clock();
    const loop = () => {
      if (disposed) return;
      const t = clock.getElapsedTime();
      const speed = state === 'processing' ? 2.2 : state === 'listening' ? 0.8 : state === 'speaking' ? 1.2 : 0.35;
      model!.rotation.y = t * speed;
      const pulse = state === 'speaking' ? 1 + Math.sin(t * 9) * 0.04 : 1;
      model!.scale.setScalar(pulse);
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    loop();
    return {
      setAvatarState(s) { state = s; },
      get placeholder() { return usingPlaceholder; },
      dispose() { disposed = true; cancelAnimationFrame(raf); renderer.dispose(); },
    };
  } catch {
    return null;
  }
}
