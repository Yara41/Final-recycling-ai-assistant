// The Faculty of Business as a 3D model, after the photo of its front in the official virtual tour: two
// storeys of light limestone in ashlar courses, four arches with green railings on the ground floor, a recessed
// glass entrance with the faculty's sign above it, and a roof with water tanks as on most roofs in Amman.
// Inside, a plausible plan (rooms from stationsLayout.ROOMS with simple furniture). Outside, a paved plaza
// with olive trees, benches, lamps and the neighbouring buildings.
// Floors are shown like the tour's dollhouse view: one clipping plane cuts the building at a height.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { BUILDING, ROOMS } from './stationsLayout.js';

const { width: W, depth: D, floorHeight: H } = BUILDING;
const FRONT = D / 2;
const WALL = 0.45;
const ARCHES = [-13, -6.8, 6.8, 13];
const WINDOWS = [-14.3, -12.3, -7.8, -5.8, 5.8, 7.8, 12.3, 14.3];
const ENTRY = 3.2; // half width of the recessed entrance
const rand = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();

function canvasTexture(size, draw, repeat = true) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Limestone laid in courses of two heights, each block a slightly different shade, as on the faculty's front.
const stoneTexture = () => canvasTexture(512, (x, n) => {
  x.fillStyle = '#e6dbc5'; x.fillRect(0, 0, n, n);
  let y = 0; let row = 0;
  while (y < n) {
    const h = row % 2 ? 44 : 60;
    let bx = -((row * 37) % 90);
    while (bx < n) {
      const w = 80 + rand() * 70;
      const v = Math.round((rand() - 0.5) * 18);
      x.fillStyle = `rgb(${230 + v},${219 + v},${197 + v})`;
      x.fillRect(bx + 2, y + 2, w - 3, h - 3);
      for (let i = 0; i < 14; i++) {
        x.fillStyle = `rgba(150,128,96,${0.05 + rand() * 0.06})`;
        x.fillRect(bx + rand() * w, y + rand() * h, 2 + rand() * 7, 1 + rand() * 3);
      }
      bx += w;
    }
    x.fillStyle = 'rgba(140,118,86,0.45)'; x.fillRect(0, y, n, 2);
    y += h; row += 1;
  }
});

const pavingTexture = () => canvasTexture(256, (x, n) => {
  x.fillStyle = '#ddd4c3'; x.fillRect(0, 0, n, n);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const v = Math.round((rand() - 0.5) * 12);
    x.fillStyle = `rgb(${221 + v},${212 + v},${195 + v})`;
    x.fillRect(i * 64 + 1, j * 64 + 1, 62, 62);
  }
  x.strokeStyle = 'rgba(120,105,85,0.35)'; x.lineWidth = 2;
  for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(i * 64, 0); x.lineTo(i * 64, n); x.stroke(); x.beginPath(); x.moveTo(0, i * 64); x.lineTo(n, i * 64); x.stroke(); }
});

// The sign over the entrance: "كلية الأعمال / FACULTY OF BUSINESS", green on white, as in the photo.
const signTexture = () => canvasTexture(1024, (x) => {
  x.canvas.height = 288;
  x.fillStyle = '#fbfaf5'; x.fillRect(0, 0, 1024, 288);
  x.strokeStyle = '#cfd6cf'; x.lineWidth = 8; x.strokeRect(4, 4, 1016, 280);
  x.fillStyle = '#1f7a4d'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = 'bold 128px "IBM Plex Sans Arabic", "Noto Kufi Arabic", Tahoma, sans-serif';
  x.direction = 'rtl'; x.fillText('كلية الأعمال', 512, 104);
  x.direction = 'ltr'; x.font = 'bold 66px Arial, sans-serif'; x.fillText('FACULTY OF BUSINESS', 512, 222);
}, false);

const ROOM_FLOOR = { cafe: '#f1e2c6', hall: '#dfe4ec', office: '#ebe4d8', class: '#e6e9dc', lobby: '#f4f1ea', library: '#eee0cc', lab: '#dde5ec' };

export function makeMaterials(clip) {
  const stoneMap = stoneTexture();
  const paving = pavingTexture(); paving.repeat.set(40, 40);
  const m = {
    stone: new THREE.MeshStandardMaterial({ map: stoneMap, roughness: 0.93, side: THREE.DoubleSide }),
    shade: new THREE.MeshStandardMaterial({ color: '#c9bb9c', roughness: 0.95, side: THREE.DoubleSide }),
    inner: new THREE.MeshStandardMaterial({ color: '#f4f0e8', roughness: 0.9, side: THREE.DoubleSide }),
    glass: new THREE.MeshStandardMaterial({ color: '#3b5262', roughness: 0.12, metalness: 0.5 }),
    frame: new THREE.MeshStandardMaterial({ color: '#2b2b2b', roughness: 0.55 }),
    rail: new THREE.MeshStandardMaterial({ color: '#1f8a6a', roughness: 0.45, metalness: 0.25 }),
    slab: new THREE.MeshStandardMaterial({ color: '#efe9dd', roughness: 0.9 }),
    corridor: new THREE.MeshStandardMaterial({ color: '#e7ece8', roughness: 0.85 }),
    wood: new THREE.MeshStandardMaterial({ color: '#9b7650', roughness: 0.7 }),
    white: new THREE.MeshStandardMaterial({ color: '#f7f7f5', roughness: 0.6 }),
    dark: new THREE.MeshStandardMaterial({ color: '#30343a', roughness: 0.5 }),
    seat: new THREE.MeshStandardMaterial({ color: '#2f5d7c', roughness: 0.7 }),
    tank: new THREE.MeshStandardMaterial({ color: '#f2f2ee', roughness: 0.5 }),
    sign: new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.6 }),
    // Outside the building (never cut).
    plaza: new THREE.MeshStandardMaterial({ map: paving, roughness: 1 }),
    grass: new THREE.MeshStandardMaterial({ color: '#8ea25a', roughness: 1 }),
    asphalt: new THREE.MeshStandardMaterial({ color: '#77746e', roughness: 1 }),
    trunk: new THREE.MeshStandardMaterial({ color: '#6b5a45', roughness: 1 }),
    olive: new THREE.MeshStandardMaterial({ color: '#7f9165', roughness: 0.95, flatShading: true }),
    neighbour: new THREE.MeshStandardMaterial({ map: stoneMap, color: '#f1ebe0', roughness: 0.95 }),
    metal: new THREE.MeshStandardMaterial({ color: '#4b5157', roughness: 0.4, metalness: 0.6 }),
    lampHead: new THREE.MeshStandardMaterial({ color: '#fff7d6', emissive: '#fff1b8', emissiveIntensity: 0.4 }),
  };
  Object.entries(ROOM_FLOOR).forEach(([k, c]) => { m[`floor_${k}`] = new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 }); });
  const cut = ['stone', 'shade', 'inner', 'glass', 'frame', 'rail', 'slab', 'corridor', 'wood', 'white', 'dark', 'seat', 'tank', 'sign',
    ...Object.keys(ROOM_FLOOR).map((k) => `floor_${k}`)];
  cut.forEach((k) => { m[k].clippingPlanes = clip; m[k].clipShadows = true; });
  return m;
}

const geoCache = new Map();
const boxGeo = (w, h, d) => {
  const k = `${w}|${h}|${d}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.BoxGeometry(w, h, d));
  return geoCache.get(k);
};
const box = (w, h, d, mat, x, y, z, shadow = true) => {
  const mesh = new THREE.Mesh(boxGeo(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow; mesh.receiveShadow = true;
  return mesh;
};

// A stone box whose texture repeats about once per 2.5 m (own geometry, so its UVs can be scaled).
function stoneBox(w, h, d, mat, x, y, z) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv; const n = geo.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const across = Math.abs(n.getX(i)) > 0.5 ? d : w;
    const up = Math.abs(n.getY(i)) > 0.5 ? d : h;
    uv.setXY(i, (uv.getX(i) * across) / 2.5, (uv.getY(i) * up) / 2.5);
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

// A flat wall with openings (holes), extruded to WALL thickness, facing +z.
function wallWithHoles(width, height, holes, mat) {
  const s = new THREE.Shape();
  s.moveTo(-width / 2, 0); s.lineTo(width / 2, 0); s.lineTo(width / 2, height); s.lineTo(-width / 2, height); s.closePath();
  holes.forEach((h) => s.holes.push(h));
  const geo = new THREE.ExtrudeGeometry(s, { depth: WALL, bevelEnabled: false });
  const pos = geo.attributes.position; const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 2.5, pos.getY(i) / 2.5);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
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

// Green railing across one arch: top and bottom rails, posts and crossed bars.
function railing(group, cx, z, mat) {
  group.add(box(5, 0.08, 0.08, mat, cx, 1.05, z), box(5, 0.08, 0.08, mat, cx, 0.12, z));
  const len = Math.hypot(1.25, 0.9); const a = Math.atan2(0.9, 1.25);
  for (let i = 0; i <= 4; i++) {
    const x = cx - 2.5 + i * 1.25;
    group.add(box(0.08, 1.0, 0.08, mat, x, 0.6, z));
    if (i < 4) {
      const d1 = box(len, 0.05, 0.05, mat, x + 0.625, 0.6, z); d1.rotation.z = a;
      const d2 = box(len, 0.05, 0.05, mat, x + 0.625, 0.6, z); d2.rotation.z = -a;
      group.add(d1, d2);
    }
  }
}

// Furniture by kind of room, low enough to stay visible when the floor is cut open.
function furnish(group, room, m) {
  const [x0, z0, x1, z1] = room.at;
  const cx = (x0 + x1) / 2; const cz = (z0 + z1) / 2; const w = x1 - x0; const d = z1 - z0;
  if (room.kind === 'cafe') {
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
      const x = x0 + 2 + i * ((w - 4) / 2); const z = z0 + 1.8 + j * ((d - 3.2) / 1);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.06, 20), m.wood);
      top.position.set(x, 0.78, z); top.castShadow = true; group.add(top);
      group.add(box(0.1, 0.75, 0.1, m.dark, x, 0.4, z));
      [[0.95, 0], [-0.95, 0], [0, 0.95], [0, -0.95]].forEach(([dx, dz]) => group.add(box(0.42, 0.45, 0.42, m.seat, x + dx, 0.25, z + dz)));
    }
    group.add(box(w * 0.5, 1.0, 0.7, m.wood, cx, 0.5, z0 + 0.6));
  } else if (room.kind === 'hall' || room.kind === 'class') {
    const rows = room.kind === 'hall' ? 5 : 3;
    for (let r = 0; r < rows; r++) {
      const z = z0 + 1.4 + r * ((d - 2.6) / Math.max(1, rows - 1));
      for (let s = 0; s < 2; s++) group.add(box(w / 2 - 1.6, 0.06, 0.55, m.wood, x0 + w / 4 + s * (w / 2), 0.74, z));
      for (let s = 0; s < 2; s++) group.add(box(w / 2 - 1.6, 0.42, 0.42, m.seat, x0 + w / 4 + s * (w / 2), 0.25, z + 0.5));
    }
    group.add(box(Math.min(5, w - 2), 1.3, 0.08, m.white, cx, 1.2, z0 + 0.25));
  } else if (room.kind === 'office') {
    const n = Math.max(1, Math.floor(w / 4));
    for (let i = 0; i < n; i++) {
      const x = x0 + 2 + i * ((w - 4) / Math.max(1, n - 1 || 1));
      group.add(box(1.5, 0.06, 0.75, m.wood, x, 0.75, cz), box(0.5, 0.5, 0.5, m.seat, x, 0.3, cz + 0.8), box(0.55, 0.38, 0.05, m.dark, x, 1.0, cz - 0.2));
    }
  } else if (room.kind === 'library') {
    for (let r = 0; r < 4; r++) group.add(box(w - 3, 1.6, 0.4, m.wood, cx, 0.85, z0 + 1.1 + r * 1.5));
    group.add(box(3, 0.06, 1.2, m.wood, cx, 0.75, z1 - 1.2));
  } else if (room.kind === 'lab') {
    for (let r = 0; r < 3; r++) {
      const z = z0 + 1.3 + r * 2.1;
      group.add(box(w - 2.5, 0.06, 0.7, m.white, cx, 0.75, z));
      for (let i = 0; i < 5; i++) group.add(box(0.55, 0.38, 0.05, m.dark, x0 + 1.8 + i * ((w - 3.6) / 4), 1.02, z - 0.15));
    }
  } else if (room.kind === 'lobby' && room.id === 'hall') {
    group.add(box(2.4, 1.0, 0.6, m.wood, cx, 0.5, z0 + 0.8));
  }
}

// Inner walls of one room: its sides, and the side on the corridor with a door in the middle.
function roomWalls(group, room, m, height, drawn) {
  const [x0, z0, x1, z1] = room.at;
  const behind = z1 <= 0; // rooms behind the corridor have their door on +z, rooms in front on -z
  const doorZ = behind ? z1 : z0;
  const w = x1 - x0; const gap = 1.6; const half = (w - gap) / 2;
  group.add(box(half, height, 0.16, m.inner, x0 + half / 2, height / 2, doorZ, false));
  group.add(box(half, height, 0.16, m.inner, x1 - half / 2, height / 2, doorZ, false));
  [x0, x1].forEach((x) => {
    const key = `${x}|${z0}|${z1}`; // rooms side by side share a wall: draw it once
    if (Math.abs(Math.abs(x) - (W / 2 - WALL)) > 0.6 && !drawn.has(key)) {
      drawn.add(key);
      group.add(box(0.16, height, z1 - z0, m.inner, x, height / 2, (z0 + z1) / 2, false));
    }
  });
}

function floorPlan(level, m) {
  const g = new THREE.Group();
  g.add(box(W - 0.3, 0.3, D - 0.3, m.slab, 0, 0.15, 0, false));
  g.add(box(W - 1.2, 0.02, 2.7, m.corridor, 0, 0.31, 0.85, false));
  const drawn = new Set();
  ROOMS[level].forEach((room) => {
    const [x0, z0, x1, z1] = room.at;
    const f = box(x1 - x0 - 0.1, 0.02, z1 - z0 - 0.1, m[`floor_${room.kind}`], (x0 + x1) / 2, 0.315, (z0 + z1) / 2, false);
    g.add(f);
    if (room.kind !== 'lobby') roomWalls(g, room, m, H - 0.3, drawn);
    furnish(g, room, m);
  });
  return g;
}

// Exterior walls of one storey: front (arches or windows), back and sides with windows.
function shell(level, m) {
  const g = new THREE.Group();
  const sideW = W / 2 - ENTRY;
  const off = W / 4 + ENTRY / 2;
  if (level === 0) {
    const l = wallWithHoles(sideW, H, ARCHES.filter((a) => a < 0).map((a) => archHole(a + off)), m.stone);
    const r = wallWithHoles(sideW, H, ARCHES.filter((a) => a > 0).map((a) => archHole(a - off)), m.stone);
    l.position.set(-(ENTRY + sideW / 2), 0, FRONT - WALL); r.position.set(ENTRY + sideW / 2, 0, FRONT - WALL);
    g.add(l, r);
    g.add(box(W - 2 * ENTRY - 0.4, H, 0.25, m.shade, 0, H / 2, FRONT - 2.6)); // back of the covered walkway
    ARCHES.forEach((a) => railing(g, a, FRONT - 0.2, m.rail));
    g.add(box(2 * ENTRY, H, 0.25, m.shade, 0, H / 2, FRONT - 1.6));
    g.add(box(3.2, 2.9, 0.1, m.glass, 0, 1.45, FRONT - 1.43), box(3.4, 0.12, 0.14, m.frame, 0, 2.95, FRONT - 1.41));
    for (let i = -3; i <= 3; i++) g.add(box(0.05, 2.9, 0.12, m.frame, i * 0.5, 1.45, FRONT - 1.4)); // gate grid
    g.add(box(7.4, 0.18, 1.4, m.stone, 0, 0.09, FRONT + 0.7)); // step at the door
  } else {
    const holes = (side) => WINDOWS.filter((w) => Math.sign(w) === side).map((w) => rectHole(w - side * off - 0.55, 1.2, w - side * off + 0.55, 2.9));
    const l = wallWithHoles(sideW, H, holes(-1), m.stone);
    const r = wallWithHoles(sideW, H, holes(1), m.stone);
    l.position.set(-(ENTRY + sideW / 2), 0, FRONT - WALL); r.position.set(ENTRY + sideW / 2, 0, FRONT - WALL);
    g.add(l, r);
    WINDOWS.forEach((w) => g.add(box(1.1, 1.7, 0.05, m.glass, w, 2.05, FRONT - WALL + 0.12), box(1.3, 0.08, 0.3, m.stone, w, 1.16, FRONT + 0.05)));
    g.add(box(2 * ENTRY, H, 0.12, m.glass, 0, H / 2, FRONT - 1.6));
    for (let i = -2; i <= 2; i++) g.add(box(0.08, H, 0.1, m.frame, i * 1.25, H / 2, FRONT - 1.5));
    [1.4, 2.8].forEach((y) => g.add(box(2 * ENTRY, 0.08, 0.1, m.frame, 0, y, FRONT - 1.5)));
  }
  g.add(stoneBox(W, H, WALL, m.stone, 0, H / 2, -FRONT + WALL / 2));
  g.add(stoneBox(WALL, H, D, m.stone, -W / 2 + WALL / 2, H / 2, 0));
  g.add(stoneBox(WALL, H, D, m.stone, W / 2 - WALL / 2, H / 2, 0));
  for (let i = 0; i < 6; i++) g.add(box(1.1, 1.5, 0.06, m.glass, -14 + i * 5.6, 2.1, -FRONT - 0.02));
  [-1, 1].forEach((s) => [-4, 2].forEach((z) => g.add(box(0.06, 1.5, 1.1, m.glass, s * (W / 2 + 0.02), 2.1, z))));
  return g;
}

function roof(m) {
  const g = new THREE.Group();
  g.add(stoneBox(W + 0.2, 0.35, D + 0.2, m.stone, 0, 0.17, 0));
  g.add(stoneBox(W + 0.2, 0.6, 0.3, m.stone, 0, 0.62, FRONT - 0.05), stoneBox(W + 0.2, 0.6, 0.3, m.stone, 0, 0.62, -FRONT + 0.05));
  g.add(stoneBox(0.3, 0.6, D, m.stone, -W / 2, 0.62, 0), stoneBox(0.3, 0.6, D, m.stone, W / 2, 0.62, 0));
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.8), m.sign);
  sign.position.set(0, 1.15, FRONT + 0.14);
  g.add(sign);
  [-4.8, 4.8].forEach((x) => g.add(box(0.5, 0.35, 0.4, m.frame, x, 1.05, FRONT - 0.4)));
  // Water tanks and air conditioning units, as on most roofs in Amman.
  [[-12, -4], [-10, -4], [11, -3]].forEach(([x, z]) => {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.3, 18), m.tank);
    t.position.set(x, 1.0, z); t.castShadow = true; g.add(t);
  });
  [[4, -5], [6, -5], [-3, -5]].forEach(([x, z]) => g.add(box(1.0, 0.7, 0.6, m.white, x, 0.7, z)));
  return g;
}

function oliveTree(m, x, z, s = 1) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * s, 0.24 * s, 1.6 * s, 7), m.trunk);
  trunk.position.y = 0.8 * s; trunk.rotation.z = 0.12; trunk.castShadow = true;
  g.add(trunk);
  [[0, 2.1, 0, 1.1], [0.7, 1.9, 0.3, 0.8], [-0.6, 2.0, -0.2, 0.85], [0.1, 2.6, -0.4, 0.75]].forEach(([dx, dy, dz, r]) => {
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(r * s, 0), m.olive);
    leaf.position.set(dx * s, dy * s, dz * s); leaf.castShadow = true;
    g.add(leaf);
  });
  g.position.set(x, 0, z);
  return g;
}

function bench(m, x, z, rot = 0) {
  const g = new THREE.Group();
  g.add(box(1.8, 0.08, 0.45, m.wood, 0, 0.45, 0), box(1.8, 0.4, 0.06, m.wood, 0, 0.75, -0.2));
  [-0.75, 0.75].forEach((dx) => g.add(box(0.08, 0.45, 0.45, m.metal, dx, 0.22, 0)));
  g.position.set(x, 0, z); g.rotation.y = rot;
  return g;
}

function lamp(m, x, z) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 4, 8), m.metal);
  pole.position.y = 2; pole.castShadow = true;
  g.add(pole, box(0.5, 0.18, 0.5, m.lampHead, 0, 4.05, 0));
  g.position.set(x, 0, z);
  return g;
}

// A neighbouring building: stone block with rows of windows.
function neighbour(m, x, z, w, h, d) {
  const g = new THREE.Group();
  g.add(box(w, h, d, m.neighbour, x, h / 2, z));
  const rows = Math.floor(h / 3.4);
  for (let r = 0; r < rows; r++) for (let i = 0; i < Math.floor(w / 3); i++) {
    g.add(box(1.0, 1.3, 0.06, m.glass, x - w / 2 + 1.5 + i * 3, 1.8 + r * 3.4, z + d / 2 + 0.03, false));
  }
  return g;
}

function site(m) {
  const g = new THREE.Group();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), m.plaza);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  g.add(ground);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(240, 9), m.asphalt);
  road.rotation.x = -Math.PI / 2; road.position.set(0, 0.01, 36); road.receiveShadow = true;
  g.add(road);
  // Planted beds with olive trees on both sides of the plaza.
  [[-14, 17], [14, 17], [-24, 10], [24, 10]].forEach(([x, z]) => {
    const bed = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.35, 28), m.grass);
    bed.position.set(x, 0.17, z); bed.receiveShadow = true;
    g.add(bed, oliveTree(m, x, z, 1.25));
  });
  [[-30, -2], [30, -2], [-8, 26], [8, 26], [-22, 24], [22, 24]].forEach(([x, z]) => g.add(oliveTree(m, x, z, 1)));
  g.add(bench(m, -7, 16, 0), bench(m, 9, 18.5, Math.PI), bench(m, -20, 13, Math.PI / 2), bench(m, 20, 13, -Math.PI / 2));
  [[-10, 21], [10, 21], [-25, 18], [25, 18], [-3, 30], [3, 30]].forEach(([x, z]) => g.add(lamp(m, x, z)));
  // The back yard between the faculty and the building behind it: a planted bed, trees, benches and lamps.
  const backBed = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 0.35, 28), m.grass);
  backBed.position.set(-1, 0.17, -16.5); backBed.receiveShadow = true;
  g.add(backBed, oliveTree(m, -1, -16.5, 1.3), oliveTree(m, 17, -17, 1), oliveTree(m, -19, -18, 1.1));
  g.add(bench(m, 3.5, -12.5, Math.PI), bench(m, -6, -19.5, 0), bench(m, 13, -19.5, 0));
  [[-9, -20], [9, -20]].forEach(([x, z]) => g.add(lamp(m, x, z)));
  g.add(neighbour(m, -W / 2 - 13, -4, 18, 7.6, 22), neighbour(m, W / 2 + 13, -4, 18, 7.6, 22), neighbour(m, 0, -30, 50, 11, 16));
  return g;
}

// Builds the faculty. Returns the storeys, the site and the materials (to dispose of them).
export function buildFaculty(clip) {
  const m = makeMaterials(clip);
  const ground = new THREE.Group();
  ground.add(floorPlan(0, m), shell(0, m));
  const first = new THREE.Group();
  first.add(floorPlan(1, m), shell(1, m));
  first.position.y = H;
  const top = roof(m);
  top.position.y = 2 * H;
  return { ground, first, roof: top, site: site(m), materials: m };
}

// A sorting station: four rounded bins (paper, plastic, metal, general) with lids and labels, and a sign.
const BIN_SPEC = [['paper', '#16a34a', 'ورق'], ['plastic', '#2563eb', 'بلاستيك'], ['metal', '#ca8a04', 'معادن'], ['general', '#6b7280', 'عامة']];
let binKit = null;
export function stationKit() {
  if (binKit) return binKit;
  const body = new RoundedBoxGeometry(0.68, 1.0, 0.62, 3, 0.08);
  const lid = new RoundedBoxGeometry(0.74, 0.1, 0.68, 2, 0.04);
  const label = new THREE.PlaneGeometry(0.5, 0.36);
  const bins = BIN_SPEC.map(([id, color, word]) => ({
    id,
    body: new THREE.MeshStandardMaterial({ color, roughness: 0.45 }),
    lid: new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.75), roughness: 0.4 }),
    label: new THREE.MeshBasicMaterial({
      map: canvasTexture(128, (x) => {
        x.canvas.height = 92;
        x.fillStyle = '#ffffff'; x.fillRect(0, 0, 128, 92);
        x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.font = 'bold 40px sans-serif'; x.fillText('♻', 64, 30);
        x.font = 'bold 26px "IBM Plex Sans Arabic", Tahoma, sans-serif'; x.direction = 'rtl'; x.fillText(word, 64, 70);
      }, false),
    }),
  }));
  const post = new THREE.MeshStandardMaterial({ color: '#3f4a42', roughness: 0.5, metalness: 0.4 });
  const board = new THREE.MeshBasicMaterial({
    map: canvasTexture(256, (x) => {
      x.canvas.height = 96;
      x.fillStyle = '#15803d'; x.fillRect(0, 0, 256, 96);
      x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = 'bold 40px "IBM Plex Sans Arabic", Tahoma, sans-serif'; x.direction = 'rtl'; x.fillText('♻ محطة فرز', 128, 50);
    }, false),
    side: THREE.DoubleSide,
  });
  binKit = { body, lid, label, bins, post, board, boardGeo: new THREE.PlaneGeometry(1.6, 0.6) };
  return binKit;
}

// Moves the dollhouse cut towards its target height and shows the roof only from outside.
export function applyCut(model, plane, target, dt) {
  const k = Math.min(1, dt * 3);
  plane.constant = Math.abs(plane.constant - target) < 0.01 ? target : plane.constant + (target - plane.constant) * k;
  model.roof.visible = target > 20;
}

export function disposeFaculty(model) {
  const seen = new Set();
  [model.ground, model.first, model.roof, model.site].forEach((g) => g.traverse((o) => {
    if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
  }));
  geoCache.clear();
  Object.values(model.materials).forEach((x) => { x.map?.dispose?.(); x.dispose?.(); });
}
