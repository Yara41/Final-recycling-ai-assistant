// The Faculty of Business as a simple 3D model, after the photo of its front in the official virtual tour:
// two storeys of light limestone, four arches with green railings on the ground floor, a recessed glass
// entrance in the middle and the faculty's sign on the roof. Three groups (ground floor, first floor, roof)
// so the model can open floor by floor to show the sorting stations inside.
import * as THREE from 'three';
import { BUILDING } from './stationsLayout.js';

const { width: W, depth: D, floorHeight: H } = BUILDING;
const FRONT = D / 2;
const WALL = 0.45;
const ARCHES = [-13, -6.8, 6.8, 13];
const WINDOWS = [-14.3, -12.3, -7.8, -5.8, 5.8, 7.8, 12.3, 14.3];
const ENTRY = 3.2; // half width of the recessed entrance

// Light limestone with the joints of the blocks drawn on it.
function stoneTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#e8dcc6'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 400; i++) {
    x.fillStyle = `rgba(${150 + Math.random() * 60},${130 + Math.random() * 50},${100 + Math.random() * 40},0.06)`;
    x.fillRect(Math.random() * 256, Math.random() * 256, 6 + Math.random() * 30, 3 + Math.random() * 10);
  }
  x.strokeStyle = 'rgba(120,100,70,0.28)'; x.lineWidth = 2;
  for (let row = 0; row < 8; row++) {
    const y = row * 32;
    x.beginPath(); x.moveTo(0, y); x.lineTo(256, y); x.stroke();
    for (let col = 0; col < 4; col++) {
      const bx = col * 64 + (row % 2) * 32;
      x.beginPath(); x.moveTo(bx, y); x.lineTo(bx, y + 32); x.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// The sign over the entrance: "كلية الأعمال / FACULTY OF BUSINESS", green on white.
function signTexture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 288;
  const x = c.getContext('2d');
  x.fillStyle = '#fbfaf5'; x.fillRect(0, 0, 1024, 288);
  x.strokeStyle = '#cfd6cf'; x.lineWidth = 8; x.strokeRect(4, 4, 1016, 280);
  x.fillStyle = '#1f7a4d'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = 'bold 128px "IBM Plex Sans Arabic", "Noto Kufi Arabic", Tahoma, sans-serif';
  x.direction = 'rtl';
  x.fillText('كلية الأعمال', 512, 104);
  x.direction = 'ltr';
  x.font = 'bold 66px Arial, sans-serif';
  x.fillText('FACULTY OF BUSINESS', 512, 222);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function makeMaterials() {
  const tex = stoneTexture();
  const stone = new THREE.MeshStandardMaterial({ map: tex, color: '#ffffff', roughness: 0.92, transparent: true });
  const shade = new THREE.MeshStandardMaterial({ color: '#cbbd9f', roughness: 0.95, transparent: true });
  const glass = new THREE.MeshStandardMaterial({ color: '#3e5566', roughness: 0.15, metalness: 0.45, transparent: true, opacity: 0.92 });
  const frame = new THREE.MeshStandardMaterial({ color: '#2a2a2a', roughness: 0.6, transparent: true });
  const rail = new THREE.MeshStandardMaterial({ color: '#1f8a6a', roughness: 0.5, metalness: 0.2, transparent: true });
  const slab = new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: 0.9 });
  const corridor = new THREE.MeshStandardMaterial({ color: '#dfe7e2', roughness: 0.9 });
  const partition = new THREE.MeshStandardMaterial({ color: '#d9cfbd', roughness: 0.9, transparent: true, opacity: 0.9 });
  const sign = new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.6, transparent: true });
  const plaza = new THREE.MeshStandardMaterial({ color: '#e6ddcc', roughness: 1 });
  return { tex, stone, shade, glass, frame, rail, slab, corridor, partition, sign, plaza };
}

const box = (w, h, d, mat, x, y, z) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
};

// Stone texture repeats about once per 2.5 m.
function stoneUV(geo, w, h) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / 2.5, (uv.getY(i) * h) / 2.5);
  uv.needsUpdate = true;
}

// A flat wall with openings (holes), extruded to WALL thickness, facing +z.
function wallWithHoles(width, height, holes, mat) {
  const s = new THREE.Shape();
  s.moveTo(-width / 2, 0); s.lineTo(width / 2, 0); s.lineTo(width / 2, height); s.lineTo(-width / 2, height); s.closePath();
  holes.forEach((h) => s.holes.push(h));
  const geo = new THREE.ExtrudeGeometry(s, { depth: WALL, bevelEnabled: false });
  const pos = geo.attributes.position; const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 2.5, pos.getY(i) / 2.5);
  uv.needsUpdate = true;
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

function archHole(cx) {
  const p = new THREE.Path();
  p.moveTo(cx - 2.5, 0.05); p.lineTo(cx + 2.5, 0.05); p.lineTo(cx + 2.5, 2.6);
  p.quadraticCurveTo(cx, 3.9, cx - 2.5, 2.6); p.closePath();
  return p;
}

function rectHole(x0, y0, x1, y1) {
  const p = new THREE.Path();
  p.moveTo(x0, y0); p.lineTo(x1, y0); p.lineTo(x1, y1); p.lineTo(x0, y1); p.closePath();
  return p;
}

// Green railing across one arch: top and bottom rails, posts and crossed bars, as in the photo.
function railing(cx, z, mat) {
  const g = new THREE.Group();
  g.add(box(5, 0.08, 0.08, mat, cx, 1.05, z), box(5, 0.08, 0.08, mat, cx, 0.12, z));
  for (let i = 0; i <= 4; i++) {
    const x = cx - 2.5 + i * 1.25;
    g.add(box(0.08, 1.0, 0.08, mat, x, 0.6, z));
    if (i < 4) {
      const len = Math.hypot(1.25, 0.9);
      const a = Math.atan2(0.9, 1.25);
      const d1 = box(len, 0.05, 0.05, mat, x + 0.625, 0.6, z); d1.rotation.z = a;
      const d2 = box(len, 0.05, 0.05, mat, x + 0.625, 0.6, z); d2.rotation.z = -a;
      g.add(d1, d2);
    }
  }
  return g;
}

// Floor slab with a corridor along the building and low room partitions, seen when the floor is opened.
function floorPlate(m, level) {
  const g = new THREE.Group();
  const plate = box(W - 0.2, 0.3, D - 0.2, m.slab, 0, 0.15, 0);
  plate.castShadow = false;
  g.add(plate);
  g.add(box(W - 2, 0.02, 3.2, m.corridor, 0, 0.31, level === 0 ? 1.6 : 0.6));
  const walls = level === 0
    ? [[-11, -3.5, 9, 0.2], [10, -3.5, 10, 0.2], [-5.5, -5, 0.2, 5], [4.5, -5, 0.2, 5]]
    : [[-9, -3.6, 13, 0.2], [9.5, -3.6, 12, 0.2], [-2.5, -5, 0.2, 5], [3.5, -5, 0.2, 5]];
  walls.forEach(([x, z, w, d]) => g.add(box(w, 1.2, d, m.partition, x, 0.9, z)));
  return g;
}

// Builds the faculty. Returns the three storeys (to open the model), the facade meshes (to fade them)
// and the materials (to dispose of them).
export function buildFaculty() {
  const m = makeMaterials();
  const facade = [];
  const keep = (mesh) => { facade.push(mesh); return mesh; };

  // Ground floor: arcade with four arches, recessed entrance in the middle.
  const ground = new THREE.Group();
  ground.add(floorPlate(m, 0));
  const leftW = W / 2 - ENTRY;
  const gl = wallWithHoles(leftW, H, ARCHES.filter((a) => a < 0).map((a) => archHole(a + W / 4 + ENTRY / 2)), m.stone);
  gl.position.set(-(ENTRY + leftW / 2), 0, FRONT - WALL);
  const gr = wallWithHoles(leftW, H, ARCHES.filter((a) => a > 0).map((a) => archHole(a - W / 4 - ENTRY / 2)), m.stone);
  gr.position.set(ENTRY + leftW / 2, 0, FRONT - WALL);
  ground.add(keep(gl), keep(gr));
  // The covered walkway behind the arches, the railings, and the entrance doors.
  ground.add(keep(box(W - 2 * ENTRY - 0.4, H, 0.3, m.shade, 0, H / 2, FRONT - 2.6)));
  ARCHES.forEach((a) => ground.add(...railing(a, FRONT - 0.2, m.rail).children.map(keep)));
  ground.add(keep(box(2 * ENTRY, H, 0.3, m.shade, 0, H / 2, FRONT - 1.6)));
  ground.add(keep(box(3.2, 2.9, 0.12, m.glass, 0, 1.45, FRONT - 1.42)), keep(box(3.4, 0.12, 0.16, m.frame, 0, 2.95, FRONT - 1.4)));
  const back = box(W, H, WALL, m.stone, 0, H / 2, -FRONT + WALL / 2); stoneUV(back.geometry, W, H);
  const sideL = box(WALL, H, D, m.stone, -W / 2 + WALL / 2, H / 2, 0); stoneUV(sideL.geometry, D, H);
  const sideR = box(WALL, H, D, m.stone, W / 2 - WALL / 2, H / 2, 0); stoneUV(sideR.geometry, D, H);
  ground.add(keep(back), keep(sideL), keep(sideR));

  // First floor: paired windows, and the glass curtain over the entrance.
  const first = new THREE.Group();
  first.add(floorPlate(m, 1));
  const winHoles = (side) => WINDOWS.filter((w) => Math.sign(w) === side)
    .map((w) => rectHole(w - side * (W / 4 + ENTRY / 2) - 0.55, 1.2, w - side * (W / 4 + ENTRY / 2) + 0.55, 2.9));
  const fl = wallWithHoles(leftW, H, winHoles(-1), m.stone);
  fl.position.set(-(ENTRY + leftW / 2), 0, FRONT - WALL);
  const fr = wallWithHoles(leftW, H, winHoles(1), m.stone);
  fr.position.set(ENTRY + leftW / 2, 0, FRONT - WALL);
  first.add(keep(fl), keep(fr));
  WINDOWS.forEach((w) => first.add(keep(box(1.1, 1.7, 0.06, m.glass, w, 2.05, FRONT - WALL + 0.1))));
  first.add(keep(box(2 * ENTRY, H, 0.3, m.glass, 0, H / 2, FRONT - 1.6)));
  for (let i = -2; i <= 2; i++) first.add(keep(box(0.08, H, 0.1, m.frame, i * 1.25, H / 2, FRONT - 1.42)));
  [1.4, 2.8].forEach((y) => first.add(keep(box(2 * ENTRY, 0.08, 0.1, m.frame, 0, y, FRONT - 1.42))));
  const back1 = box(W, H, WALL, m.stone, 0, H / 2, -FRONT + WALL / 2); stoneUV(back1.geometry, W, H);
  const side1L = box(WALL, H, D, m.stone, -W / 2 + WALL / 2, H / 2, 0); stoneUV(side1L.geometry, D, H);
  const side1R = box(WALL, H, D, m.stone, W / 2 - WALL / 2, H / 2, 0); stoneUV(side1R.geometry, D, H);
  first.add(keep(back1), keep(side1L), keep(side1R));
  first.position.y = H;

  // Roof: slab, low parapet, the sign and two floodlights.
  const roof = new THREE.Group();
  roof.add(keep(box(W + 0.2, 0.35, D + 0.2, m.stone, 0, 0.17, 0)));
  roof.add(keep(box(W + 0.2, 0.55, 0.3, m.stone, 0, 0.6, FRONT - 0.05)));
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.8), m.sign);
  sign.position.set(0, 1.1, FRONT + 0.12);
  roof.add(keep(sign));
  [-4.8, 4.8].forEach((x) => roof.add(keep(box(0.5, 0.35, 0.4, m.frame, x, 1.0, FRONT - 0.4))));
  roof.position.y = 2 * H;

  // The plaza in front and two neighbouring buildings, as in the photo.
  const site = new THREE.Group();
  const ground0 = new THREE.Mesh(new THREE.CircleGeometry(80, 48), m.plaza);
  ground0.rotation.x = -Math.PI / 2; ground0.position.y = -0.02; ground0.receiveShadow = true;
  site.add(ground0);
  [-1, 1].forEach((s) => {
    const n = box(14, 7.4, 20, m.shade, s * (W / 2 + 10), 3.7, -6);
    site.add(n);
  });

  return { ground, first, roof, site, facade, materials: m };
}

// Opens the model by e (0 = closed, 1 = open): storeys rise, walls fade and the roof goes away.
const FADED = ['stone', 'shade', 'glass', 'frame', 'rail'];
export function setOpen(model, e, lift) {
  model.first.position.y = H + lift * e;
  model.roof.position.y = 2 * H + 2 * lift * e + 3 * e;
  model.roof.visible = e < 0.55;
  const op = 1 - 0.85 * e;
  FADED.forEach((name) => {
    const mat = model.materials[name];
    mat.opacity = name === 'glass' ? 0.92 * op : op;
    mat.depthWrite = op > 0.9;
  });
  model.materials.sign.opacity = 1 - 0.6 * e;
}

export function disposeFaculty(model) {
  const seen = new Set();
  [model.ground, model.first, model.roof, model.site].forEach((g) => g.traverse((o) => {
    if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
  }));
  Object.values(model.materials).forEach((x) => { x.map?.dispose?.(); x.dispose?.(); });
}
