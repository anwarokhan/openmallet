// Small three.js viewer for generated parts. Orbit, zoom, pan; show/hide the finger and guard.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const COLORS = { splint: 0x1f7d76, guard: 0x2f4a57, finger: 0xe2c6b2 };

export class Viewer {
  constructor(el, { autoRotate = false, background = null } = {}) {
    this.el = el;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    el.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    if (background) this.scene.background = new THREE.Color(background);
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.5, 2000);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.autoRotate = autoRotate && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.controls.autoRotateSpeed = 1.1;

    this.scene.add(new THREE.HemisphereLight(0xf2f7f7, 0x5c6a70, 1.4));
    const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(60, 120, 80); this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xbfe3df, 1.2); rim.position.set(-80, 40, -90); this.scene.add(rim);

    this.root = new THREE.Group();
    this.root.rotation.x = -Math.PI / 2;           // generator is z-up, three.js is y-up
    this.scene.add(this.root);
    this.meshes = {};
    this.show = { finger: true, guard: true, splint: true };

    this._resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    };
    new ResizeObserver(this._resize).observe(el);
    this._resize();
    const loop = () => { this.controls.update(); this.renderer.render(this.scene, this.camera); this._raf = requestAnimationFrame(loop); };
    loop();
  }

  material(kind) {
    if (kind === "finger") {
      return new THREE.MeshStandardMaterial({ color: COLORS.finger, roughness: 0.75, transparent: true, opacity: 0.38, depthWrite: false });
    }
    return new THREE.MeshPhysicalMaterial({
      color: COLORS[kind] || COLORS.splint, roughness: 0.32, metalness: 0.0,
      clearcoat: 0.6, clearcoatRoughness: 0.35, sheen: 0.2, side: THREE.DoubleSide,
    });
  }

  setParts(parts, { fit = true } = {}) {
    for (const m of Object.values(this.meshes)) { this.root.remove(m); m.geometry.dispose(); }
    this.meshes = {};
    for (const p of parts) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(p.verts, 3));
      g.setIndex(new THREE.BufferAttribute(p.faces, 1));
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, this.material(p.kind));
      mesh.renderOrder = p.kind === "finger" ? 2 : 1;
      mesh.userData.kind = p.kind;
      this.root.add(mesh);
      this.meshes[p.kind] = mesh;
    }
    this.applyVisibility();
    if (fit) this.fit();
  }

  applyVisibility() {
    for (const [k, m] of Object.entries(this.meshes)) m.visible = this.show[k] !== false;
  }

  toggle(kind, on) { this.show[kind] = on; this.applyVisibility(); }

  fit() {
    const box = new THREE.Box3();
    for (const m of Object.values(this.meshes)) if (m.visible && m.userData.kind !== "finger") box.expandByObject(m);
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2;
    const d = r / Math.sin((this.camera.fov * Math.PI) / 360) * 1.05;
    this.controls.target.copy(c);
    this.camera.position.copy(c).add(new THREE.Vector3(0.75, 0.42, 0.95).normalize().multiplyScalar(d));
    this.camera.near = d / 50; this.camera.far = d * 20; this.camera.updateProjectionMatrix();
    this.controls.update();
  }
}

// Compact mesh format used for the homepage model: JSON header + int16 vertices + uint32 faces.
export async function loadPackedParts(url) {
  const buf = await (await fetch(url)).arrayBuffer();
  const hlen = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hlen)));
  let off = 4 + hlen;
  return head.parts.map(p => {
    off = Math.ceil(off / 4) * 4;
    const q = new Int16Array(buf, off, p.nv * 3); off += p.nv * 6;
    off = Math.ceil(off / 4) * 4;
    const faces = new Uint32Array(buf, off, p.nf * 3); off += p.nf * 12;
    const verts = new Float32Array(p.nv * 3);
    for (let i = 0; i < q.length; i++) verts[i] = q[i] * head.scale + head.origin[i % 3];
    return { kind: p.kind, name: p.name, verts, faces };
  });
}
